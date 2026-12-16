import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetAiQuotaForTests,
  getClientIp,
  takeAiQuota,
} from "@/server/rate-limit";

function req(ip: string): Request {
  return new Request("http://localhost/api/ai-chat", {
    method: "POST",
    headers: { "cf-connecting-ip": ip },
  });
}

describe("takeAiQuota", () => {
  beforeEach(() => __resetAiQuotaForTests());

  it("membaca IP dari header proxy", () => {
    const r = new Request("http://x", {
      headers: { "x-forwarded-for": "10.0.0.1, 172.16.0.1" },
    });
    expect(getClientIp(r)).toBe("10.0.0.1");
  });

  it("membatasi 8 permintaan per IP per menit lalu pulih", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 8; i++) {
      expect(takeAiQuota(req("1.1.1.1"), t0 + i).ok).toBe(true);
    }
    const blocked = takeAiQuota(req("1.1.1.1"), t0 + 10);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.scope).toBe("ip");
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    }
    // IP lain tetap boleh
    expect(takeAiQuota(req("2.2.2.2"), t0 + 10).ok).toBe(true);
    // Setelah jendela 60 detik lewat, IP pertama pulih
    expect(takeAiQuota(req("1.1.1.1"), t0 + 61_000).ok).toBe(true);
  });

  it("membatasi total global agar tidak melewati kuota Gemini", () => {
    const t0 = 5_000_000;
    let allowed = 0;
    for (let i = 0; i < 20; i++) {
      if (takeAiQuota(req(`9.9.9.${i}`), t0 + i).ok) allowed++;
    }
    expect(allowed).toBe(13);
    const blocked = takeAiQuota(req("8.8.8.8"), t0 + 30);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.scope).toBe("global");
  });
});

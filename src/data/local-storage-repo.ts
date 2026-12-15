import {
  AppDataSnapshotSchema,
  type AppDataSnapshot,
  type DailyRecord,
  type Product,
  type ProductionPlan,
} from "@/domain/types";
import type { AppRepository } from "./repository";
import { APP_DATA_VERSION, createSeedSnapshot } from "./seed-data";

const STORAGE_KEY = "larisrapi_data_v2";

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function createEmptySnapshot(): AppDataSnapshot {
  return {
    version: APP_DATA_VERSION,
    products: [],
    records: [],
    plans: [],
  };
}

export class LocalStorageRepository implements AppRepository {
  loadSnapshot(): AppDataSnapshot {
    if (!canUseLocalStorage()) {
      return createEmptySnapshot();
    }

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const empty = createEmptySnapshot();
        this.saveSnapshot(empty);
        return empty;
      }

      const parsed = AppDataSnapshotSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        const empty = createEmptySnapshot();
        this.saveSnapshot(empty);
        return empty;
      }
      return parsed.data;
    } catch {
      const empty = createEmptySnapshot();
      this.saveSnapshot(empty);
      return empty;
    }
  }

  saveSnapshot(snapshot: AppDataSnapshot): void {
    if (!canUseLocalStorage()) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  }

  resetToDemo(): AppDataSnapshot {
    const seeded = createSeedSnapshot();
    this.saveSnapshot(seeded);
    return seeded;
  }

  clearAllData(): AppDataSnapshot {
    const empty = createEmptySnapshot();
    this.saveSnapshot(empty);
    return empty;
  }

  upsertProduct(product: Product): AppDataSnapshot {
    const snapshot = this.loadSnapshot();
    const idx = snapshot.products.findIndex((p) => p.id === product.id);
    const nextProducts =
      idx >= 0
        ? snapshot.products.map((p, i) => (i === idx ? product : p))
        : [...snapshot.products, product];

    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      products: nextProducts,
    };
    this.saveSnapshot(nextSnapshot);
    return nextSnapshot;
  }

  deleteProduct(productId: string): AppDataSnapshot {
    const snapshot = this.loadSnapshot();
    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      products: snapshot.products.filter((p) => p.id !== productId),
      records: snapshot.records.filter((r) => r.productId !== productId),
      plans: snapshot.plans.filter((pl) => pl.productId !== productId),
    };
    this.saveSnapshot(nextSnapshot);
    return nextSnapshot;
  }

  upsertRecords(incoming: DailyRecord[]): AppDataSnapshot {
    const snapshot = this.loadSnapshot();
    const nextRecords = [...snapshot.records];

    for (const rec of incoming) {
      const idx = nextRecords.findIndex(
        (existing) =>
          existing.id === rec.id ||
          (existing.date === rec.date && existing.productId === rec.productId)
      );
      if (idx >= 0) {
        nextRecords[idx] = rec;
      } else {
        nextRecords.push(rec);
      }
    }

    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      records: nextRecords,
    };
    this.saveSnapshot(nextSnapshot);
    return nextSnapshot;
  }

  deleteRecord(recordId: string): AppDataSnapshot {
    const snapshot = this.loadSnapshot();
    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      records: snapshot.records.filter((r) => r.id !== recordId),
    };
    this.saveSnapshot(nextSnapshot);
    return nextSnapshot;
  }

  upsertPlan(plan: ProductionPlan): AppDataSnapshot {
    return this.upsertPlans([plan]);
  }

  upsertPlans(incoming: ProductionPlan[]): AppDataSnapshot {
    const snapshot = this.loadSnapshot();
    const nextPlans = [...snapshot.plans];

    for (const plan of incoming) {
      const idx = nextPlans.findIndex(
        (existing) =>
          existing.id === plan.id ||
          (existing.targetDate === plan.targetDate &&
            existing.productId === plan.productId)
      );
      if (idx >= 0) {
        nextPlans[idx] = plan;
      } else {
        nextPlans.push(plan);
      }
    }

    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      plans: nextPlans,
    };
    this.saveSnapshot(nextSnapshot);
    return nextSnapshot;
  }
}

export const localRepository = new LocalStorageRepository();

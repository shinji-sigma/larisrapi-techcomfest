"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  createEmptySnapshot,
  localRepository,
} from "@/data/local-storage-repo";
import { getLocalDateString } from "@/domain/formatting";
import {
  AppDataSnapshotSchema,
  type AppDataSnapshot,
  type DailyRecord,
  type Product,
  type ProductionPlan,
} from "@/domain/types";

interface AppStoreContextValue {
  hydrated: boolean;
  today: string;
  products: Product[];
  records: DailyRecord[];
  plans: ProductionPlan[];
  upsertProduct: (product: Product) => void;
  deleteProduct: (productId: string) => void;
  upsertRecords: (records: DailyRecord[]) => void;
  deleteRecord: (recordId: string) => void;
  upsertPlan: (plan: ProductionPlan) => void;
  upsertPlans: (plans: ProductionPlan[]) => void;
  resetToDemo: () => void;
  clearAllData: () => void;
  exportJson: () => string;
  importJson: (jsonText: string) => { ok: boolean; error?: string };
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [today, setToday] = useState<string>(() => getLocalDateString());
  const [snapshot, setSnapshot] = useState<AppDataSnapshot>(() =>
    createEmptySnapshot()
  );

  useEffect(() => {
    setToday(getLocalDateString());
    const loaded = localRepository.loadSnapshot();
    setSnapshot(loaded);
    setHydrated(true);
  }, []);

  const upsertProduct = useCallback((product: Product) => {
    setSnapshot(localRepository.upsertProduct(product));
  }, []);

  const deleteProduct = useCallback((productId: string) => {
    setSnapshot(localRepository.deleteProduct(productId));
  }, []);

  const upsertRecords = useCallback((records: DailyRecord[]) => {
    setSnapshot(localRepository.upsertRecords(records));
  }, []);

  const deleteRecord = useCallback((recordId: string) => {
    setSnapshot(localRepository.deleteRecord(recordId));
  }, []);

  const upsertPlan = useCallback((plan: ProductionPlan) => {
    setSnapshot(localRepository.upsertPlan(plan));
  }, []);

  const upsertPlans = useCallback((plans: ProductionPlan[]) => {
    setSnapshot(localRepository.upsertPlans(plans));
  }, []);

  const resetToDemo = useCallback(() => {
    const next = localRepository.resetToDemo();
    setSnapshot(next);
  }, []);

  const clearAllData = useCallback(() => {
    const next = localRepository.clearAllData();
    setSnapshot(next);
  }, []);

  const exportJson = useCallback(() => {
    return JSON.stringify(snapshot, null, 2);
  }, [snapshot]);

  const importJson = useCallback((jsonText: string) => {
    try {
      const raw = JSON.parse(jsonText);
      const parsed = AppDataSnapshotSchema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: "Format file JSON tidak sesuai skema LarisRapi.",
        };
      }
      localRepository.saveSnapshot(parsed.data);
      setSnapshot(parsed.data);
      return { ok: true };
    } catch {
      return { ok: false, error: "File bukan JSON yang valid." };
    }
  }, []);

  const value = useMemo<AppStoreContextValue>(
    () => ({
      hydrated,
      today,
      products: snapshot.products,
      records: snapshot.records,
      plans: snapshot.plans,
      upsertProduct,
      deleteProduct,
      upsertRecords,
      deleteRecord,
      upsertPlan,
      upsertPlans,
      resetToDemo,
      clearAllData,
      exportJson,
      importJson,
    }),
    [
      hydrated,
      today,
      snapshot,
      upsertProduct,
      deleteProduct,
      upsertRecords,
      deleteRecord,
      upsertPlan,
      upsertPlans,
      resetToDemo,
      clearAllData,
      exportJson,
      importJson,
    ]
  );

  return (
    <AppStoreContext.Provider value={value}>
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore harus digunakan di dalam AppStoreProvider");
  }
  return ctx;
}

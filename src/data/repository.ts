import type {
  AppDataSnapshot,
  DailyRecord,
  Product,
  ProductionPlan,
} from "@/domain/types";

export interface AppRepository {
  loadSnapshot(): AppDataSnapshot;
  saveSnapshot(snapshot: AppDataSnapshot): void;
  resetToDemo(): AppDataSnapshot;
  clearAllData(): AppDataSnapshot;
  upsertProduct(product: Product): AppDataSnapshot;
  deleteProduct(productId: string): AppDataSnapshot;
  upsertRecords(records: DailyRecord[]): AppDataSnapshot;
  deleteRecord(recordId: string): AppDataSnapshot;
  upsertPlan(plan: ProductionPlan): AppDataSnapshot;
  upsertPlans(plans: ProductionPlan[]): AppDataSnapshot;
}

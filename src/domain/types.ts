import { z } from "zod";

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const ProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Nama produk wajib diisi"),
  aliases: z.array(z.string().trim().min(1)).default([]),
  unit: z.string().trim().min(1).default("pcs"),
  costPerUnit: z.number().nonnegative().nullable(),
  sellingPrice: z.number().nonnegative().nullable(),
  defaultBatchQty: z.number().int().nonnegative(),
  isActive: z.boolean().default(true),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Product = z.infer<typeof ProductSchema>;

export const SourceTypeSchema = z.enum(["manual", "natural_language"]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const DailyRecordSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(DATE_REGEX, "Format tanggal harus YYYY-MM-DD"),
  productId: z.string().min(1),
  producedQty: z.number().int().nonnegative(),
  soldQty: z.number().int().nonnegative(),
  sharedQty: z.number().int().nonnegative(),
  wastedQty: z.number().int().nonnegative(),
  remainingQty: z.number().int().nonnegative(),
  soldOutBeforeClose: z.boolean(),
  soldOutTime: z.string().nullable(),
  costPerUnitSnapshot: z.number().nonnegative().nullable(),
  sourceType: SourceTypeSchema,
  rawInputText: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type DailyRecord = z.infer<typeof DailyRecordSchema>;

export type DraftField =
  | "productId"
  | "producedQty"
  | "soldQty"
  | "sharedQty"
  | "wastedQty"
  | "soldOutBeforeClose"
  | "general";

export interface DraftValidationIssue {
  field: DraftField;
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface DraftRecordItem {
  tempId: string;
  date: string;
  matchedProductId: string | null;
  detectedProductName: string;
  producedQty: number | null;
  soldQty: number | null;
  sharedQty: number | null;
  wastedQty: number | null;
  soldOutBeforeClose: boolean;
  soldOutTime: string | null;
  notes: string | null;
  rawSegment: string;
  sourceType: SourceType;
  inferredFields: string[];
  issues: DraftValidationIssue[];
}

export type StockStatus =
  | "sold_out_early"
  | "sold_out"
  | "low_remaining"
  | "has_waste"
  | "normal"
  | "no_record";

export interface DailyProductStatus {
  productId: string;
  productName: string;
  unit: string;
  recordId: string | null;
  hasRecord: boolean;
  producedQty: number;
  soldQty: number;
  sharedQty: number;
  wastedQty: number;
  remainingQty: number;
  sellThroughRate: number;
  wasteRate: number;
  costPerUnitUsed: number | null;
  estimatedWasteCost: number | null;
  estimatedSharedCost: number | null;
  estimatedRevenue: number | null;
  soldOutBeforeClose: boolean;
  soldOutTime: string | null;
  notes: string | null;
  stockStatus: StockStatus;
}

export interface DailySummary {
  date: string;
  recordedProductCount: number;
  totalActiveProducts: number;
  totalProduced: number;
  totalSold: number;
  totalShared: number;
  totalWasted: number;
  totalRemaining: number;
  overallSellThroughRate: number;
  overallWasteRate: number;
  soldOutBeforeCloseCount: number;
  estimatedWasteCostTotal: number | null;
  wasteCostCoveredProducts: number;
  wasteCostMissingProducts: number;
  estimatedSharedCostTotal: number | null;
  sharedCostCoveredProducts: number;
  sharedCostMissingProducts: number;
  perProduct: DailyProductStatus[];
}

export type RecommendationReasonCode =
  | "SOLD_OUT_BOOST"
  | "HIGH_WASTE_REDUCE"
  | "STABLE_BUFFER"
  | "INSUFFICIENT_HISTORY";

export interface ProductionRecommendation {
  targetDate: string;
  productId: string;
  productName: string;
  unit: string;
  recommendedQty: number;
  baselineDemand: number;
  avgProduced: number;
  avgWasteRate: number;
  recentSoldOutDays: number;
  historyDaysUsed: number;
  reasonCode: RecommendationReasonCode;
  explanation: string;
  formulaSummary: string;
}

export const ProductionPlanSchema = z.object({
  id: z.string().min(1),
  targetDate: z.string().regex(DATE_REGEX),
  productId: z.string().min(1),
  recommendedQtySnapshot: z.number().int().nonnegative(),
  plannedQty: z.number().int().nonnegative(),
  deltaFromRecommendation: z.number().int(),
  userNote: z.string().nullable(),
  status: z.enum(["draft", "confirmed"]),
  updatedAt: z.string(),
});

export type ProductionPlan = z.infer<typeof ProductionPlanSchema>;

export const AppDataSnapshotSchema = z.object({
  version: z.number().int().positive(),
  products: z.array(ProductSchema),
  records: z.array(DailyRecordSchema),
  plans: z.array(ProductionPlanSchema),
});

export type AppDataSnapshot = z.infer<typeof AppDataSnapshotSchema>;

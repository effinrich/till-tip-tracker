import type { DayPool, Preferences, Shift, TillSnapshot, TipEntry, TipOutRule } from "@/data/types";

/** Remote book. Implementations talk to Supabase; tests use an in-memory fake. */
export type CloudBook = {
  fetchAll(cached?: TillSnapshot): Promise<TillSnapshot>;
  upsertShift(shift: Shift): Promise<void>;
  deleteShift(id: string): Promise<void>;
  upsertEntry(entry: TipEntry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  replaceAll(snapshot: TillSnapshot): Promise<void>;
  clearAll(): Promise<void>;
  replaceRules(rules: TipOutRule[]): Promise<void>;
  upsertDayPool(pool: DayPool): Promise<void>;
  upsertPreferences(preferences: Preferences): Promise<void>;
};

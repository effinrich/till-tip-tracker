import type { DayPool, NewShift, NewTipEntry, Preferences, Shift, TipEntry, TipEntryListItem, TipOutRule, TipOutRuleInput, TillSnapshot } from "@/data/types";

export type ShiftReviewEntry = Omit<NewTipEntry, "shiftId">;

/**
 * Persistence boundary for Till.
 *
 * Screens talk only to this interface. The on-device book is SQLite, with a
 * localStorage fallback on web. When Supabase is configured, a synced
 * repository keeps that book as the offline cache and pushes it to the cloud.
 */
export interface TillRepository {
  listShifts(): Promise<Shift[]>;
  getShift(id: string): Promise<Shift | null>;
  createShift(input: NewShift): Promise<Shift>;
  createShiftWithEntry(input: NewShift, entry: ShiftReviewEntry): Promise<{ shift: Shift; entry: TipEntry }>;
  updateShift(id: string, input: NewShift): Promise<Shift>;
  deleteShift(id: string): Promise<void>;
  listEntries(): Promise<TipEntryListItem[]>;
  getEntry(id: string): Promise<TipEntry | null>;
  createEntry(input: NewTipEntry): Promise<TipEntry>;
  updateEntry(id: string, input: NewTipEntry): Promise<TipEntry>;
  deleteEntry(id: string): Promise<void>;
  replaceAll(snapshot: TillSnapshot): Promise<void>;
  clearAll(): Promise<void>;
  listTipOutRules(): Promise<TipOutRule[]>;
  saveTipOutRules(rules: TipOutRuleInput[]): Promise<TipOutRule[]>;
  listDayPools(): Promise<DayPool[]>;
  saveDayPool(input: { date: string; pooled: boolean; shareCents: number }): Promise<DayPool>;
  getPreferences(): Promise<Preferences>;
  savePreferences(input: { weekStartsOn?: number; rulesConfigured?: boolean }): Promise<Preferences>;
}

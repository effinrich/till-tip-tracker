import type { NewServiceDay, NewShift, NewTipEntry, ServiceDay, Shift, TipEntry, TipEntryListItem, TillSnapshot } from "@/data/types";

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
  updateShift(id: string, input: NewShift): Promise<Shift>;
  deleteShift(id: string): Promise<void>;
  listDays(): Promise<ServiceDay[]>;
  getDay(date: string): Promise<ServiceDay | null>;
  saveDay(input: NewServiceDay): Promise<ServiceDay>;
  listEntries(): Promise<TipEntryListItem[]>;
  getEntry(id: string): Promise<TipEntry | null>;
  createEntry(input: NewTipEntry): Promise<TipEntry>;
  updateEntry(id: string, input: NewTipEntry): Promise<TipEntry>;
  deleteEntry(id: string): Promise<void>;
  replaceAll(snapshot: TillSnapshot): Promise<void>;
  clearAll(): Promise<void>;
}

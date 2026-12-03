import type { NewShift, NewTipEntry, Shift, TipEntry, TipEntryListItem, TillSnapshot } from "@/data/types";

/**
 * Persistence boundary for Till.
 *
 * Screens talk only to this interface. The current implementations are
 * on-device (SQLite, with a localStorage fallback on web). A future sync
 * backend can implement the same methods without changing the UI.
 */
export interface TillRepository {
  listShifts(): Promise<Shift[]>;
  getShift(id: string): Promise<Shift | null>;
  createShift(input: NewShift): Promise<Shift>;
  updateShift(id: string, input: NewShift): Promise<Shift>;
  deleteShift(id: string): Promise<void>;
  listEntries(): Promise<TipEntryListItem[]>;
  getEntry(id: string): Promise<TipEntry | null>;
  createEntry(input: NewTipEntry): Promise<TipEntry>;
  updateEntry(id: string, input: NewTipEntry): Promise<TipEntry>;
  deleteEntry(id: string): Promise<void>;
  replaceAll(snapshot: TillSnapshot): Promise<void>;
  clearAll(): Promise<void>;
}

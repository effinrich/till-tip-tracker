import type { SQLiteDatabase } from "expo-sqlite";

import { createId } from "@/data/ids";
import type { LocalStore } from "@/data/localStore";
import type { TillRepository } from "@/data/repository";
import { parseSyncState, type SyncStore } from "@/data/sync/state";
import { isRole, type Shift, type TipEntry, type TipEntryListItem } from "@/data/types";
import { assertEntry, assertShift } from "@/data/validate";

type ShiftRow = {
  id: string;
  date: string;
  start_minutes: number;
  end_minutes: number | null;
  role: string;
  venue: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

type EntryRow = {
  id: string;
  shift_id: string | null;
  occurred_at: string;
  sales_cents: number;
  cash_tip_cents: number;
  card_tip_cents: number;
  notes: string;
  ocr_text: string | null;
  receipt_base64?: string | null;
  has_receipt?: number;
  created_at: string;
  updated_at: string;
};

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  start_minutes INTEGER NOT NULL,
  end_minutes INTEGER,
  role TEXT NOT NULL,
  venue TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT
);
CREATE TABLE IF NOT EXISTS tip_entries (
  id TEXT PRIMARY KEY NOT NULL,
  shift_id TEXT,
  occurred_at TEXT NOT NULL,
  sales_cents INTEGER NOT NULL,
  cash_tip_cents INTEGER NOT NULL,
  card_tip_cents INTEGER NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  ocr_text TEXT,
  receipt_base64 TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT,
  FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS sync_state (
  user_id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_occurred ON tip_entries(occurred_at);
CREATE INDEX IF NOT EXISTS idx_entries_shift ON tip_entries(shift_id);
CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts(date);
`;

const USER_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_shifts_user ON shifts(user_id);
CREATE INDEX IF NOT EXISTS idx_entries_user ON tip_entries(user_id);
`;

function mapShift(row: ShiftRow): Shift {
  return {
    id: row.id,
    date: row.date,
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    role: isRole(row.role) ? row.role : "other",
    venue: row.venue,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntry(row: EntryRow, includeReceipt: boolean): TipEntry {
  return {
    id: row.id,
    shiftId: row.shift_id,
    occurredAt: row.occurred_at,
    salesCents: row.sales_cents,
    cashTipCents: row.cash_tip_cents,
    cardTipCents: row.card_tip_cents,
    notes: row.notes,
    ocrText: row.ocr_text,
    receiptBase64: includeReceipt ? (row.receipt_base64 ?? null) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapListItem(row: EntryRow): TipEntryListItem {
  const entry = mapEntry(row, false);
  const { receiptBase64: _receipt, ...rest } = entry;
  return { ...rest, hasReceipt: row.has_receipt === 1 };
}

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(SCHEMA);
  await ensureColumn(db, "shifts", "user_id", "TEXT");
  await ensureColumn(db, "tip_entries", "user_id", "TEXT");
  await db.execAsync(USER_INDEXES);
}

async function ensureColumn(db: SQLiteDatabase, table: "shifts" | "tip_entries", column: string, type: string): Promise<void> {
  const rows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (rows.some((row) => row.name === column)) return;
  await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

export function createSqliteLocalStore(db: SQLiteDatabase): LocalStore {
  return {
    repoFor(userId) {
      return createSqliteRepository(db, userId);
    },
    async adoptLegacy(userId) {
      const shifts = await db.getAllAsync<ShiftRow>("SELECT * FROM shifts WHERE user_id IS NULL");
      const entries = await db.getAllAsync<EntryRow>("SELECT * FROM tip_entries WHERE user_id IS NULL");
      if (shifts.length === 0 && entries.length === 0) return { shifts: [], entries: [] };
      await db.withTransactionAsync(async () => {
        await db.runAsync("UPDATE shifts SET user_id = ? WHERE user_id IS NULL", userId);
        await db.runAsync("UPDATE tip_entries SET user_id = ? WHERE user_id IS NULL", userId);
      });
      return { shifts: shifts.map(mapShift), entries: entries.map((row) => mapEntry(row, true)) };
    },
    syncStore: createSqliteSyncStore(db),
  };
}

export function createSqliteSyncStore(db: SQLiteDatabase): SyncStore {
  return {
    async load(userId) {
      const row = await db.getFirstAsync<{ payload: string }>("SELECT payload FROM sync_state WHERE user_id = ?", userId);
      if (!row) return null;
      return parseSyncState(row.payload, userId);
    },
    async save(state) {
      await db.runAsync(
        `INSERT INTO sync_state (user_id, payload) VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload`,
        state.userId,
        JSON.stringify(state),
      );
    },
  };
}

export function createSqliteRepository(db: SQLiteDatabase, userId: string): TillRepository {
  return {
    async listShifts() {
      const rows = await db.getAllAsync<ShiftRow>(
        "SELECT * FROM shifts WHERE user_id = ? ORDER BY date DESC, start_minutes DESC",
        userId,
      );
      return rows.map(mapShift);
    },
    async getShift(id) {
      const row = await db.getFirstAsync<ShiftRow>("SELECT * FROM shifts WHERE id = ? AND user_id = ?", id, userId);
      return row ? mapShift(row) : null;
    },
    async createShift(input) {
      assertShift(input);
      const now = new Date().toISOString();
      const shift: Shift = {
        id: createId(),
        ...input,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      await db.runAsync(
        `INSERT INTO shifts (id, date, start_minutes, end_minutes, role, venue, notes, created_at, updated_at, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        shift.id,
        shift.date,
        shift.startMinutes,
        shift.endMinutes,
        shift.role,
        shift.venue,
        shift.notes,
        shift.createdAt,
        shift.updatedAt,
        userId,
      );
      return shift;
    },
    async updateShift(id, input) {
      assertShift(input);
      const now = new Date().toISOString();
      const result = await db.runAsync(
        `UPDATE shifts
         SET date = ?, start_minutes = ?, end_minutes = ?, role = ?, venue = ?, notes = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        input.date,
        input.startMinutes,
        input.endMinutes,
        input.role,
        input.venue.trim(),
        input.notes.trim(),
        now,
        id,
        userId,
      );
      if (result.changes === 0) throw new Error("That shift is no longer on this device.");
      const shift = await this.getShift(id);
      if (!shift) throw new Error("That shift is no longer on this device.");
      return shift;
    },
    async deleteShift(id) {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          "UPDATE tip_entries SET shift_id = NULL, updated_at = ? WHERE shift_id = ? AND user_id = ?",
          new Date().toISOString(),
          id,
          userId,
        );
        await db.runAsync("DELETE FROM shifts WHERE id = ? AND user_id = ?", id, userId);
      });
    },
    async listEntries() {
      const rows = await db.getAllAsync<EntryRow>(
        `SELECT id, shift_id, occurred_at, sales_cents, cash_tip_cents, card_tip_cents, notes, ocr_text, created_at, updated_at,
                CASE WHEN receipt_base64 IS NULL OR receipt_base64 = '' THEN 0 ELSE 1 END AS has_receipt
         FROM tip_entries
         WHERE user_id = ?
         ORDER BY occurred_at DESC`,
        userId,
      );
      return rows.map(mapListItem);
    },
    async getEntry(id) {
      const row = await db.getFirstAsync<EntryRow>("SELECT * FROM tip_entries WHERE id = ? AND user_id = ?", id, userId);
      return row ? mapEntry(row, true) : null;
    },
    async createEntry(input) {
      assertEntry(input);
      const now = new Date().toISOString();
      const entry: TipEntry = {
        id: createId(),
        ...input,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      await insertEntry(db, entry, userId);
      return entry;
    },
    async updateEntry(id, input) {
      assertEntry(input);
      const now = new Date().toISOString();
      const result = await db.runAsync(
        `UPDATE tip_entries
         SET shift_id = ?, occurred_at = ?, sales_cents = ?, cash_tip_cents = ?, card_tip_cents = ?,
             notes = ?, ocr_text = ?, receipt_base64 = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        input.shiftId,
        input.occurredAt,
        input.salesCents,
        input.cashTipCents,
        input.cardTipCents,
        input.notes.trim(),
        input.ocrText,
        input.receiptBase64,
        now,
        id,
        userId,
      );
      if (result.changes === 0) throw new Error("That check is no longer on this device.");
      const entry = await this.getEntry(id);
      if (!entry) throw new Error("That check is no longer on this device.");
      return entry;
    },
    async deleteEntry(id) {
      await db.runAsync("DELETE FROM tip_entries WHERE id = ? AND user_id = ?", id, userId);
    },
    async replaceAll(snapshot) {
      await db.withTransactionAsync(async () => {
        await db.runAsync("DELETE FROM tip_entries WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM shifts WHERE user_id = ?", userId);
        for (const shift of snapshot.shifts) {
          await db.runAsync(
            `INSERT INTO shifts (id, date, start_minutes, end_minutes, role, venue, notes, created_at, updated_at, user_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            shift.id,
            shift.date,
            shift.startMinutes,
            shift.endMinutes,
            shift.role,
            shift.venue,
            shift.notes,
            shift.createdAt,
            shift.updatedAt,
            userId,
          );
        }
        for (const entry of snapshot.entries) {
          await insertEntry(db, entry, userId);
        }
      });
    },
    async clearAll() {
      await db.withTransactionAsync(async () => {
        await db.runAsync("DELETE FROM tip_entries WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM shifts WHERE user_id = ?", userId);
      });
    },
  };
}

async function insertEntry(db: SQLiteDatabase, entry: TipEntry, userId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO tip_entries (
      id, shift_id, occurred_at, sales_cents, cash_tip_cents, card_tip_cents, notes, ocr_text, receipt_base64, created_at, updated_at, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entry.id,
    entry.shiftId,
    entry.occurredAt,
    entry.salesCents,
    entry.cashTipCents,
    entry.cardTipCents,
    entry.notes,
    entry.ocrText,
    entry.receiptBase64,
    entry.createdAt,
    entry.updatedAt,
    userId,
  );
}

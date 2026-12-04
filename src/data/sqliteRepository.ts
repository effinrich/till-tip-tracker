import type { SQLiteDatabase } from "expo-sqlite";

import type { WeekStartsOn } from "@/data/dates";
import { createId } from "@/data/ids";
import type { LocalStore } from "@/data/localStore";
import type { TillRepository } from "@/data/repository";
import { parseSyncState, type SyncStore } from "@/data/sync/state";
import { isRole, isTipOutRole, type ServiceDay, type Shift, type TipEntry, type TipEntryListItem, type TipOut } from "@/data/types";
import { assertDay, assertEntry, assertShift } from "@/data/validate";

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
CREATE TABLE IF NOT EXISTS tip_outs (
  id TEXT PRIMARY KEY NOT NULL,
  shift_id TEXT NOT NULL,
  role TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT,
  FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
  UNIQUE (shift_id, role)
);
CREATE TABLE IF NOT EXISTS service_days (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  pooled INTEGER NOT NULL,
  pooled_share_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  UNIQUE (user_id, date)
);
CREATE TABLE IF NOT EXISTS preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_occurred ON tip_entries(occurred_at);
CREATE INDEX IF NOT EXISTS idx_entries_shift ON tip_entries(shift_id);
CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts(date);
CREATE INDEX IF NOT EXISTS idx_tip_outs_shift ON tip_outs(shift_id);
CREATE INDEX IF NOT EXISTS idx_tip_outs_user ON tip_outs(user_id);
CREATE INDEX IF NOT EXISTS idx_service_days_user ON service_days(user_id, date);
`;

const USER_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_shifts_user ON shifts(user_id);
CREATE INDEX IF NOT EXISTS idx_entries_user ON tip_entries(user_id);
`;

type TipOutRow = {
  id: string;
  shift_id: string;
  role: string;
  amount_cents: number;
  created_at: string;
  updated_at: string;
};

type DayRow = {
  id: string;
  date: string;
  pooled: number;
  pooled_share_cents: number;
  created_at: string;
  updated_at: string;
};

function mapShift(row: ShiftRow, tipOuts: TipOut[] = []): Shift {
  return {
    id: row.id,
    date: row.date,
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    role: isRole(row.role) ? row.role : "other",
    venue: row.venue,
    notes: row.notes,
    tipOuts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDay(row: DayRow): ServiceDay {
  return {
    id: row.id,
    date: row.date,
    pooled: row.pooled === 1,
    pooledShareCents: row.pooled_share_cents,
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
      if (shifts.length === 0 && entries.length === 0) return { shifts: [], entries: [], days: [] };
      await db.withTransactionAsync(async () => {
        await db.runAsync("UPDATE shifts SET user_id = ? WHERE user_id IS NULL", userId);
        await db.runAsync("UPDATE tip_entries SET user_id = ? WHERE user_id IS NULL", userId);
        await db.runAsync("UPDATE tip_outs SET user_id = ? WHERE user_id IS NULL", userId);
      });
      const tipOuts = await loadTipOutMap(db, userId);
      return {
        shifts: shifts.map((row) => mapShift(row, tipOuts.get(row.id) ?? [])),
        entries: entries.map((row) => mapEntry(row, true)),
        days: [],
      };
    },
    syncStore: createSqliteSyncStore(db),
    async getWeekStartsOn(userId) {
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM preferences WHERE key = ?", weekKey(userId));
      return row?.value === "1" ? 1 : 0;
    },
    async setWeekStartsOn(userId, value: WeekStartsOn) {
      await db.runAsync(
        `INSERT INTO preferences (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        weekKey(userId),
        String(value),
      );
    },
  };
}

function weekKey(userId: string): string {
  return `weekStartsOn:${userId}`;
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
      const tipOuts = await loadTipOutMap(db, userId);
      return rows.map((row) => mapShift(row, tipOuts.get(row.id) ?? []));
    },
    async getShift(id) {
      const row = await db.getFirstAsync<ShiftRow>("SELECT * FROM shifts WHERE id = ? AND user_id = ?", id, userId);
      if (!row) return null;
      const tipOuts = await loadTipOutsForShift(db, id, userId);
      return mapShift(row, tipOuts);
    },
    async createShift(input) {
      const tipOuts = assertShift(input);
      const now = new Date().toISOString();
      const shift: Shift = {
        id: createId(),
        ...input,
        tipOuts,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      await db.withTransactionAsync(async () => {
        await insertShift(db, shift, userId);
        await replaceTipOuts(db, shift, userId);
      });
      return shift;
    },
    async updateShift(id, input) {
      const tipOuts = assertShift(input);
      const now = new Date().toISOString();
      let missing = false;
      await db.withTransactionAsync(async () => {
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
        if (result.changes === 0) {
          missing = true;
          return;
        }
        await replaceTipOuts(db, { id, updatedAt: now, tipOuts }, userId);
      });
      if (missing) throw new Error("That shift is no longer on this device.");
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
        await db.runAsync("DELETE FROM tip_outs WHERE shift_id = ? AND user_id = ?", id, userId);
        await db.runAsync("DELETE FROM shifts WHERE id = ? AND user_id = ?", id, userId);
      });
    },
    async listDays() {
      const rows = await db.getAllAsync<DayRow>(
        "SELECT * FROM service_days WHERE user_id = ? ORDER BY date DESC",
        userId,
      );
      return rows.map(mapDay);
    },
    async getDay(date) {
      const row = await db.getFirstAsync<DayRow>("SELECT * FROM service_days WHERE user_id = ? AND date = ?", userId, date);
      return row ? mapDay(row) : null;
    },
    async saveDay(input) {
      assertDay(input);
      const now = new Date().toISOString();
      const existing = await this.getDay(input.date);
      const day: ServiceDay = {
        id: existing?.id ?? `${userId}:${input.date}`,
        date: input.date,
        pooled: input.pooled,
        pooledShareCents: input.pooledShareCents,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await db.runAsync(
        `INSERT INTO service_days (id, date, pooled, pooled_share_cents, created_at, updated_at, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET
           pooled = excluded.pooled,
           pooled_share_cents = excluded.pooled_share_cents,
           updated_at = excluded.updated_at`,
        day.id,
        day.date,
        day.pooled ? 1 : 0,
        day.pooledShareCents,
        day.createdAt,
        day.updatedAt,
        userId,
      );
      const saved = await this.getDay(input.date);
      if (!saved) throw new Error("Could not save that day.");
      return saved;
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
        await db.runAsync("DELETE FROM tip_outs WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM service_days WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM tip_entries WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM shifts WHERE user_id = ?", userId);
        for (const shift of snapshot.shifts) {
          await insertShift(db, shift, userId);
          await replaceTipOuts(db, shift, userId);
        }
        for (const entry of snapshot.entries) {
          await insertEntry(db, entry, userId);
        }
        for (const day of snapshot.days ?? []) {
          await db.runAsync(
            `INSERT INTO service_days (id, date, pooled, pooled_share_cents, created_at, updated_at, user_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            day.id,
            day.date,
            day.pooled ? 1 : 0,
            day.pooledShareCents,
            day.createdAt,
            day.updatedAt,
            userId,
          );
        }
      });
    },
    async clearAll() {
      await db.withTransactionAsync(async () => {
        await db.runAsync("DELETE FROM tip_outs WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM service_days WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM tip_entries WHERE user_id = ?", userId);
        await db.runAsync("DELETE FROM shifts WHERE user_id = ?", userId);
      });
    },
  };
}

async function insertShift(db: SQLiteDatabase, shift: Shift, userId: string): Promise<void> {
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

async function replaceTipOuts(db: SQLiteDatabase, shift: Pick<Shift, "id" | "updatedAt" | "tipOuts">, userId: string): Promise<void> {
  await db.runAsync("DELETE FROM tip_outs WHERE shift_id = ? AND user_id = ?", shift.id, userId);
  for (const tipOut of shift.tipOuts ?? []) {
    await db.runAsync(
      `INSERT INTO tip_outs (id, shift_id, role, amount_cents, created_at, updated_at, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `${shift.id}:${tipOut.role}`,
      shift.id,
      tipOut.role,
      tipOut.amountCents,
      shift.updatedAt,
      shift.updatedAt,
      userId,
    );
  }
}

async function loadTipOutMap(db: SQLiteDatabase, userId: string): Promise<Map<string, TipOut[]>> {
  const rows = await db.getAllAsync<TipOutRow>("SELECT * FROM tip_outs WHERE user_id = ?", userId);
  const map = new Map<string, TipOut[]>();
  for (const row of rows) {
    if (!isTipOutRole(row.role) || row.amount_cents <= 0) continue;
    const list = map.get(row.shift_id) ?? [];
    list.push({ role: row.role, amountCents: row.amount_cents });
    map.set(row.shift_id, list);
  }
  return map;
}

async function loadTipOutsForShift(db: SQLiteDatabase, shiftId: string, userId: string): Promise<TipOut[]> {
  const rows = await db.getAllAsync<TipOutRow>("SELECT * FROM tip_outs WHERE shift_id = ? AND user_id = ?", shiftId, userId);
  return rows.flatMap((row) => (isTipOutRole(row.role) && row.amount_cents > 0 ? [{ role: row.role, amountCents: row.amount_cents }] : []));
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

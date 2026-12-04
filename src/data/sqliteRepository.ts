import type { SQLiteDatabase } from "expo-sqlite";

import { createId } from "@/data/ids";
import type { LocalStore } from "@/data/localStore";
import type { ShiftReviewEntry, TillRepository } from "@/data/repository";
import { parseSyncState, type SyncStore } from "@/data/sync/state";
import { normalizeCategorySales, normalizeRules, normalizeTipOuts, presentShift } from "@/data/tipOuts";
import {
  dayPoolId,
  defaultPreferences,
  isRole,
  type CategorySale,
  type DayPool,
  type NewShift,
  type Preferences,
  type Shift,
  type TipEntry,
  type TipEntryListItem,
  type TipOutKind,
  type TipOutLine,
  type TipOutRule,
} from "@/data/types";
import { assertEntry, assertPool, assertPreferences, assertShift, assertShiftChildren, assertTipOutRules } from "@/data/validate";

type ShiftRow = {
  id: string;
  date: string;
  start_minutes: number;
  end_minutes: number | null;
  role: string;
  venue: string;
  notes: string;
  net_sales_cents?: number | null;
  gross_sales_cents?: number | null;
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
CREATE TABLE IF NOT EXISTS shift_category_sales (
  id TEXT PRIMARY KEY NOT NULL,
  shift_id TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity INTEGER,
  sales_cents INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  user_id TEXT,
  FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS shift_tip_outs (
  id TEXT PRIMARY KEY NOT NULL,
  shift_id TEXT NOT NULL,
  role TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  percent_bps INTEGER NOT NULL,
  categories TEXT NOT NULL,
  basis_cents INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  user_id TEXT,
  FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tip_out_rules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  percent_bps INTEGER NOT NULL,
  categories TEXT NOT NULL,
  flat_cents INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS day_pools (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  pooled INTEGER NOT NULL,
  share_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date)
);
CREATE TABLE IF NOT EXISTS preferences (
  user_id TEXT PRIMARY KEY NOT NULL,
  week_starts_on INTEGER NOT NULL,
  rules_configured INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_category_shift ON shift_category_sales(shift_id);
CREATE INDEX IF NOT EXISTS idx_tip_out_shift ON shift_tip_outs(shift_id);
`;

const USER_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_shifts_user ON shifts(user_id);
CREATE INDEX IF NOT EXISTS idx_entries_user ON tip_entries(user_id);
`;

type CategoryRow = {
  id: string;
  shift_id: string;
  category: string;
  quantity: number | null;
  sales_cents: number;
  sort_order: number;
};

type TipOutDbRow = {
  id: string;
  shift_id: string;
  role: string;
  label: string;
  kind: string;
  percent_bps: number;
  categories: string;
  basis_cents: number;
  amount_cents: number;
  sort_order: number;
};

function mapShift(row: ShiftRow, categories: CategorySale[], tipOuts: TipOutLine[]): Shift {
  return presentShift({
    id: row.id,
    date: row.date,
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    role: isRole(row.role) ? row.role : "other",
    venue: row.venue,
    notes: row.notes,
    netSalesCents: row.net_sales_cents ?? null,
    grossSalesCents: row.gross_sales_cents ?? null,
    categorySales: categories,
    tipOuts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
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
  await ensureColumn(db, "shifts", "net_sales_cents", "INTEGER");
  await ensureColumn(db, "shifts", "gross_sales_cents", "INTEGER");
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
      return { shifts: shifts.map((row) => mapShift(row, [], [])), entries: entries.map((row) => mapEntry(row, true)) };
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
      const children = await loadChildren(db, userId);
      return rows.map((row) => mapShift(row, children.categories.get(row.id) ?? [], children.tipOuts.get(row.id) ?? []));
    },
    async getShift(id) {
      const row = await db.getFirstAsync<ShiftRow>("SELECT * FROM shifts WHERE id = ? AND user_id = ?", id, userId);
      if (!row) return null;
      const children = await loadChildren(db, userId, id);
      return mapShift(row, children.categories.get(id) ?? [], children.tipOuts.get(id) ?? []);
    },
    async createShift(input) {
      assertShift(input);
      const now = new Date().toISOString();
      const categorySales = normalizeCategorySales(input.categorySales);
      const shift: Shift = presentShift({
        id: createId(),
        date: input.date,
        startMinutes: input.startMinutes,
        endMinutes: input.endMinutes,
        role: input.role,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        netSalesCents: input.netSalesCents ?? null,
        grossSalesCents: input.grossSalesCents ?? null,
        categorySales,
        tipOuts: normalizeTipOuts(input.tipOuts ?? [], categorySales),
        createdAt: now,
        updatedAt: now,
      });
      assertShiftChildren(shift.categorySales ?? [], shift.tipOuts ?? []);
      await db.withTransactionAsync(async () => {
        await insertShift(db, shift, userId);
        await insertChildren(db, shift, userId);
      });
      return shift;
    },
    async createShiftWithEntry(input, entryInput) {
      const shift = await buildStoredShift(input);
      const entry = buildStoredEntry(shift.id, entryInput);
      await db.withTransactionAsync(async () => {
        await insertShift(db, shift, userId);
        await insertChildren(db, shift, userId);
        await insertEntry(db, entry, userId);
      });
      return { shift, entry };
    },
    async updateShift(id, input) {
      assertShift(input);
      const current = await this.getShift(id);
      if (!current) throw new Error("That shift is no longer on this device.");
      const now = new Date().toISOString();
      const categorySales = input.categorySales === undefined ? (current.categorySales ?? []) : normalizeCategorySales(input.categorySales);
      const tipOuts =
        input.tipOuts === undefined && input.categorySales === undefined
          ? (current.tipOuts ?? [])
          : normalizeTipOuts(input.tipOuts ?? current.tipOuts ?? [], categorySales);
      const shift: Shift = presentShift({
        ...current,
        date: input.date,
        startMinutes: input.startMinutes,
        endMinutes: input.endMinutes,
        role: input.role,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        netSalesCents: input.netSalesCents === undefined ? (current.netSalesCents ?? null) : input.netSalesCents,
        grossSalesCents: input.grossSalesCents === undefined ? (current.grossSalesCents ?? null) : input.grossSalesCents,
        categorySales,
        tipOuts,
        updatedAt: now,
      });
      assertShiftChildren(shift.categorySales ?? [], shift.tipOuts ?? []);
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE shifts
           SET date = ?, start_minutes = ?, end_minutes = ?, role = ?, venue = ?, notes = ?,
               net_sales_cents = ?, gross_sales_cents = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
          shift.date,
          shift.startMinutes,
          shift.endMinutes,
          shift.role,
          shift.venue,
          shift.notes,
          shift.netSalesCents ?? null,
          shift.grossSalesCents ?? null,
          shift.updatedAt,
          id,
          userId,
        );
        await db.runAsync("DELETE FROM shift_category_sales WHERE shift_id = ? AND user_id = ?", id, userId);
        await db.runAsync("DELETE FROM shift_tip_outs WHERE shift_id = ? AND user_id = ?", id, userId);
        await insertChildren(db, shift, userId);
      });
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
        await db.runAsync("DELETE FROM shift_category_sales WHERE shift_id = ? AND user_id = ?", id, userId);
        await db.runAsync("DELETE FROM shift_tip_outs WHERE shift_id = ? AND user_id = ?", id, userId);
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
        await deleteUserBook(db, userId);
        for (const shift of snapshot.shifts) {
          const stored = presentShift(shift);
          await insertShift(db, stored, userId);
          await insertChildren(db, stored, userId);
        }
        for (const entry of snapshot.entries) {
          await insertEntry(db, entry, userId);
        }
        for (const rule of snapshot.tipOutRules ?? []) await insertRule(db, rule, userId);
        for (const pool of snapshot.dayPools ?? []) await insertPool(db, pool, userId);
        if (snapshot.preferences?.updatedAt) await insertPreferences(db, snapshot.preferences, userId);
      });
    },
    async clearAll() {
      await db.withTransactionAsync(async () => {
        await deleteUserBook(db, userId);
      });
    },
    async listTipOutRules() {
      const rows = await db.getAllAsync<RuleDbRow>("SELECT * FROM tip_out_rules WHERE user_id = ? ORDER BY sort_order, label", userId);
      return rows.map(mapRule);
    },
    async saveTipOutRules(rules) {
      const now = new Date().toISOString();
      const stored = normalizeRules(rules, now);
      assertTipOutRules(stored);
      const current = await this.getPreferences();
      const preferences: Preferences = { ...current, rulesConfigured: true, updatedAt: now };
      await db.withTransactionAsync(async () => {
        await db.runAsync("DELETE FROM tip_out_rules WHERE user_id = ?", userId);
        for (const rule of stored) await insertRule(db, rule, userId);
        await insertPreferences(db, preferences, userId);
      });
      return stored;
    },
    async listDayPools() {
      const rows = await db.getAllAsync<PoolDbRow>("SELECT * FROM day_pools WHERE user_id = ? ORDER BY date DESC", userId);
      return rows.map(mapPool);
    },
    async saveDayPool(input) {
      assertPool(input);
      const now = new Date().toISOString();
      const existing = await db.getFirstAsync<PoolDbRow>("SELECT * FROM day_pools WHERE user_id = ? AND date = ?", userId, input.date);
      const pool: DayPool = {
        id: existing?.id ?? dayPoolId(userId, input.date),
        date: input.date,
        pooled: input.pooled,
        shareCents: input.shareCents,
        createdAt: existing?.created_at ?? now,
        updatedAt: now,
      };
      await insertPool(db, pool, userId);
      return pool;
    },
    async getPreferences() {
      const row = await db.getFirstAsync<PrefsDbRow>("SELECT * FROM preferences WHERE user_id = ?", userId);
      return row ? mapPreferences(row) : defaultPreferences();
    },
    async savePreferences(input) {
      const current = await this.getPreferences();
      const next: Preferences = {
        weekStartsOn: input.weekStartsOn ?? current.weekStartsOn,
        rulesConfigured: input.rulesConfigured ?? current.rulesConfigured,
        updatedAt: new Date().toISOString(),
      };
      assertPreferences(next);
      await insertPreferences(db, next, userId);
      return next;
    },
  };
}

type RuleDbRow = {
  id: string;
  role: string;
  label: string;
  kind: string;
  percent_bps: number;
  categories: string;
  flat_cents: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type PoolDbRow = {
  id: string;
  date: string;
  pooled: number;
  share_cents: number;
  created_at: string;
  updated_at: string;
};

type PrefsDbRow = {
  week_starts_on: number;
  rules_configured: number;
  updated_at: string;
};

function mapRule(row: RuleDbRow): TipOutRule {
  return {
    id: row.id,
    role: isRole(row.role) ? row.role : "other",
    label: row.label,
    kind: row.kind === "flat" ? "flat" : "percent",
    percentBps: row.percent_bps,
    categories: parseCategories(row.categories),
    flatCents: row.flat_cents,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPool(row: PoolDbRow): DayPool {
  return {
    id: row.id,
    date: row.date,
    pooled: row.pooled === 1,
    shareCents: row.share_cents,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPreferences(row: PrefsDbRow): Preferences {
  const week = row.week_starts_on;
  return {
    weekStartsOn: Number.isInteger(week) && week >= 0 && week <= 6 ? week : 0,
    rulesConfigured: row.rules_configured === 1,
    updatedAt: row.updated_at,
  };
}

function parseCategories(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

async function loadChildren(db: SQLiteDatabase, userId: string, shiftId?: string): Promise<{ categories: Map<string, CategorySale[]>; tipOuts: Map<string, TipOutLine[]> }> {
  const categories = new Map<string, CategorySale[]>();
  const tipOuts = new Map<string, TipOutLine[]>();
  const categoryRows = shiftId
    ? await db.getAllAsync<CategoryRow>("SELECT * FROM shift_category_sales WHERE user_id = ? AND shift_id = ? ORDER BY sort_order", userId, shiftId)
    : await db.getAllAsync<CategoryRow>("SELECT * FROM shift_category_sales WHERE user_id = ? ORDER BY sort_order", userId);
  const tipRows = shiftId
    ? await db.getAllAsync<TipOutDbRow>("SELECT * FROM shift_tip_outs WHERE user_id = ? AND shift_id = ? ORDER BY sort_order", userId, shiftId)
    : await db.getAllAsync<TipOutDbRow>("SELECT * FROM shift_tip_outs WHERE user_id = ? ORDER BY sort_order", userId);
  for (const row of categoryRows) {
    const list = categories.get(row.shift_id) ?? [];
    list.push({ id: row.id, category: row.category, quantity: row.quantity, salesCents: row.sales_cents, sortOrder: row.sort_order });
    categories.set(row.shift_id, list);
  }
  for (const row of tipRows) {
    const list = tipOuts.get(row.shift_id) ?? [];
    const kind: TipOutKind = row.kind === "flat" ? "flat" : "percent";
    list.push({
      id: row.id,
      role: isRole(row.role) ? row.role : "other",
      label: row.label,
      kind,
      percentBps: row.percent_bps,
      categories: parseCategories(row.categories),
      basisCents: row.basis_cents,
      amountCents: row.amount_cents,
      sortOrder: row.sort_order,
    });
    tipOuts.set(row.shift_id, list);
  }
  return { categories, tipOuts };
}

function buildStoredShift(input: NewShift): Shift {
  assertShift(input);
  const now = new Date().toISOString();
  const categorySales = normalizeCategorySales(input.categorySales);
  const shift = presentShift({
    id: createId(),
    date: input.date,
    startMinutes: input.startMinutes,
    endMinutes: input.endMinutes,
    role: input.role,
    venue: input.venue.trim(),
    notes: input.notes.trim(),
    netSalesCents: input.netSalesCents ?? null,
    grossSalesCents: input.grossSalesCents ?? null,
    categorySales,
    tipOuts: normalizeTipOuts(input.tipOuts ?? [], categorySales),
    createdAt: now,
    updatedAt: now,
  });
  assertShiftChildren(shift.categorySales ?? [], shift.tipOuts ?? []);
  return shift;
}

function buildStoredEntry(shiftId: string, input: ShiftReviewEntry): TipEntry {
  const now = new Date().toISOString();
  const entry: TipEntry = {
    id: createId(),
    shiftId,
    occurredAt: input.occurredAt,
    salesCents: input.salesCents,
    cashTipCents: input.cashTipCents,
    cardTipCents: input.cardTipCents,
    notes: input.notes.trim(),
    ocrText: input.ocrText,
    receiptBase64: input.receiptBase64,
    createdAt: now,
    updatedAt: now,
  };
  assertEntry(entry);
  return entry;
}

async function insertShift(db: SQLiteDatabase, shift: Shift, userId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO shifts (
      id, date, start_minutes, end_minutes, role, venue, notes, net_sales_cents, gross_sales_cents, created_at, updated_at, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    shift.id,
    shift.date,
    shift.startMinutes,
    shift.endMinutes,
    shift.role,
    shift.venue,
    shift.notes,
    shift.netSalesCents ?? null,
    shift.grossSalesCents ?? null,
    shift.createdAt,
    shift.updatedAt,
    userId,
  );
}

async function insertChildren(db: SQLiteDatabase, shift: Shift, userId: string): Promise<void> {
  for (const sale of shift.categorySales ?? []) {
    await db.runAsync(
      `INSERT INTO shift_category_sales (id, shift_id, category, quantity, sales_cents, sort_order, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      sale.id,
      shift.id,
      sale.category,
      sale.quantity,
      sale.salesCents,
      sale.sortOrder,
      userId,
    );
  }
  for (const line of shift.tipOuts ?? []) {
    await db.runAsync(
      `INSERT INTO shift_tip_outs (
        id, shift_id, role, label, kind, percent_bps, categories, basis_cents, amount_cents, sort_order, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      line.id,
      shift.id,
      line.role,
      line.label,
      line.kind,
      line.percentBps,
      JSON.stringify(line.categories),
      line.basisCents,
      line.amountCents,
      line.sortOrder,
      userId,
    );
  }
}

async function insertRule(db: SQLiteDatabase, rule: TipOutRule, userId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO tip_out_rules (
      id, user_id, role, label, kind, percent_bps, categories, flat_cents, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    rule.id,
    userId,
    rule.role,
    rule.label,
    rule.kind,
    rule.percentBps,
    JSON.stringify(rule.categories),
    rule.flatCents,
    rule.sortOrder,
    rule.createdAt,
    rule.updatedAt,
  );
}

async function insertPool(db: SQLiteDatabase, pool: DayPool, userId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO day_pools (id, user_id, date, pooled, share_cents, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET
       pooled = excluded.pooled,
       share_cents = excluded.share_cents,
       updated_at = excluded.updated_at`,
    pool.id,
    userId,
    pool.date,
    pool.pooled ? 1 : 0,
    pool.shareCents,
    pool.createdAt,
    pool.updatedAt,
  );
}

async function insertPreferences(db: SQLiteDatabase, preferences: Preferences, userId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO preferences (user_id, week_starts_on, rules_configured, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       week_starts_on = excluded.week_starts_on,
       rules_configured = excluded.rules_configured,
       updated_at = excluded.updated_at`,
    userId,
    preferences.weekStartsOn,
    preferences.rulesConfigured ? 1 : 0,
    preferences.updatedAt,
  );
}

async function deleteUserBook(db: SQLiteDatabase, userId: string): Promise<void> {
  await db.runAsync("DELETE FROM tip_entries WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM shift_tip_outs WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM shift_category_sales WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM shifts WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM tip_out_rules WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM day_pools WHERE user_id = ?", userId);
  await db.runAsync("DELETE FROM preferences WHERE user_id = ?", userId);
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

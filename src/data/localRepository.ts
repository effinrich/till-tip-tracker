import type { LocalStore } from "@/data/localStore";
import { createId } from "@/data/ids";
import type { ShiftReviewEntry, TillRepository } from "@/data/repository";
import { createMemorySyncStore } from "@/data/sync/state";
import { normalizeCategorySales, normalizeRules, normalizeTipOuts, presentShift } from "@/data/tipOuts";
import { dayPoolId, defaultPreferences, isRole, type DayPool, type NewTipEntry, type Preferences, type Shift, type TipEntry, type TipEntryListItem, type TipOutRule, type TillSnapshot } from "@/data/types";
import { assertEntry, assertPool, assertPreferences, assertShift, assertShiftChildren, assertTipOutRules } from "@/data/validate";

const STORAGE_KEY = "till.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem"> | null;

type StoredShift = Shift & { userId: string | null };
type StoredEntry = TipEntry & { userId: string | null };
type StoredRule = TipOutRule & { userId: string | null };
type StoredPool = DayPool & { userId: string | null };
type StoredPreferences = Preferences & { userId: string | null };

type Memory = {
  shifts: StoredShift[];
  entries: StoredEntry[];
  rules: StoredRule[];
  pools: StoredPool[];
  preferences: StoredPreferences[];
};

function empty(): Memory {
  return { shifts: [], entries: [], rules: [], pools: [], preferences: [] };
}

function stripShift(shift: StoredShift): Shift {
  const { userId: _userId, ...rest } = shift;
  return presentShift(rest);
}

function stripEntry(entry: StoredEntry): TipEntry {
  const { userId: _userId, ...rest } = entry;
  return rest;
}

function withoutReceipt(entry: TipEntry): TipEntryListItem {
  const { receiptBase64, ...rest } = entry;
  return { ...rest, hasReceipt: Boolean(receiptBase64) };
}

function sortShifts(shifts: Shift[]): Shift[] {
  return [...shifts].sort((left, right) => {
    if (left.date !== right.date) return left.date < right.date ? 1 : -1;
    return right.startMinutes - left.startMinutes;
  });
}

function loadMemory(storage: StorageLike): Memory {
  if (!storage) return empty();
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return empty();
  try {
    const parsed = JSON.parse(raw) as { shifts?: unknown; entries?: unknown; rules?: unknown; pools?: unknown; preferences?: unknown };
    return {
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts.map(readShift).filter((shift): shift is StoredShift => shift !== null) : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries.map(readEntry).filter((entry): entry is StoredEntry => entry !== null) : [],
      rules: Array.isArray(parsed.rules) ? parsed.rules.map(readRule).filter((rule): rule is StoredRule => rule !== null) : [],
      pools: Array.isArray(parsed.pools) ? parsed.pools.map(readPool).filter((pool): pool is StoredPool => pool !== null) : [],
      preferences: Array.isArray(parsed.preferences) ? parsed.preferences.map(readPreferences).filter((item): item is StoredPreferences => item !== null) : [],
    };
  } catch {
    return empty();
  }
}

function saveMemory(storage: StorageLike, memory: Memory) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(memory));
}

/**
 * JSON document store. Used when SQLite's web build cannot open.
 * Each signed-in user only sees rows claimed for that account.
 */
export function createMemoryBook(storage: StorageLike): LocalStore {
  let memory = loadMemory(storage);
  const persist = () => saveMemory(storage, memory);
  return {
    repoFor(userId) {
      return createScopedRepository(
        () => memory,
        (next) => {
          memory = next;
          persist();
        },
        userId,
      );
    },
    async adoptLegacy(userId) {
      const shifts = memory.shifts.filter((shift) => shift.userId == null);
      const entries = memory.entries.filter((entry) => entry.userId == null);
      if (shifts.length === 0 && entries.length === 0) return { shifts: [], entries: [] };
      memory = {
        ...memory,
        shifts: memory.shifts.map((shift) => (shift.userId == null ? { ...shift, userId } : shift)),
        entries: memory.entries.map((entry) => (entry.userId == null ? { ...entry, userId } : entry)),
      };
      persist();
      return { shifts: shifts.map(stripShift), entries: entries.map(stripEntry) };
    },
    syncStore: createMemorySyncStore(storage),
  };
}

function createScopedRepository(read: () => Memory, write: (memory: Memory) => void, userId: string): TillRepository {
  const mineShift = (shift: StoredShift) => shift.userId === userId;
  const mineEntry = (entry: StoredEntry) => entry.userId === userId;

  return {
    async listShifts() {
      return sortShifts(read().shifts.filter(mineShift).map(stripShift));
    },
    async getShift(id) {
      const shift = read().shifts.find((item) => item.id === id && mineShift(item));
      return shift ? stripShift(shift) : null;
    },
    async createShift(input) {
      assertShift(input);
      const now = new Date().toISOString();
      const categorySales = normalizeCategorySales(input.categorySales);
      const shift: StoredShift = {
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
        userId,
      };
      assertShiftChildren(shift.categorySales ?? [], shift.tipOuts ?? []);
      const memory = read();
      write({ ...memory, shifts: [...memory.shifts, shift] });
      return stripShift(shift);
    },
    async createShiftWithEntry(input, entryInput) {
      assertShift(input);
      const now = new Date().toISOString();
      const categorySales = normalizeCategorySales(input.categorySales);
      const shift: StoredShift = {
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
        userId,
      };
      assertShiftChildren(shift.categorySales ?? [], shift.tipOuts ?? []);
      const entry = storedEntry(shift.id, entryInput, now, userId);
      const memory = read();
      write({ ...memory, shifts: [...memory.shifts, shift], entries: [...memory.entries, entry] });
      return { shift: stripShift(shift), entry: stripEntry(entry) };
    },
    async updateShift(id, input) {
      assertShift(input);
      const memory = read();
      const index = memory.shifts.findIndex((shift) => shift.id === id && mineShift(shift));
      if (index < 0) throw new Error("That shift is no longer on this device.");
      const current = memory.shifts[index];
      if (!current) throw new Error("That shift is no longer on this device.");
      const categorySales = input.categorySales === undefined ? (current.categorySales ?? []) : normalizeCategorySales(input.categorySales);
      const tipOuts =
        input.tipOuts === undefined && input.categorySales === undefined
          ? (current.tipOuts ?? [])
          : normalizeTipOuts(input.tipOuts ?? current.tipOuts ?? [], categorySales);
      const next: StoredShift = {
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
        updatedAt: new Date().toISOString(),
        userId,
      };
      assertShiftChildren(next.categorySales ?? [], next.tipOuts ?? []);
      const shifts = memory.shifts.slice();
      shifts[index] = next;
      write({ ...memory, shifts });
      return stripShift(next);
    },
    async deleteShift(id) {
      const memory = read();
      write({
        ...memory,
        shifts: memory.shifts.filter((shift) => !(shift.id === id && mineShift(shift))),
        entries: memory.entries.map((entry) => (entry.shiftId === id && mineEntry(entry) ? { ...entry, shiftId: null } : entry)),
      });
    },
    async listEntries() {
      return read()
        .entries.filter(mineEntry)
        .map(stripEntry)
        .sort((left, right) => (left.occurredAt < right.occurredAt ? 1 : -1))
        .map(withoutReceipt);
    },
    async getEntry(id) {
      const entry = read().entries.find((item) => item.id === id && mineEntry(item));
      return entry ? stripEntry(entry) : null;
    },
    async createEntry(input) {
      return saveEntry(null, input);
    },
    async updateEntry(id, input) {
      return saveEntry(id, input);
    },
    async deleteEntry(id) {
      const memory = read();
      write({ ...memory, entries: memory.entries.filter((entry) => !(entry.id === id && mineEntry(entry))) });
    },
    async replaceAll(snapshot: TillSnapshot) {
      const memory = read();
      const preferences = snapshot.preferences?.updatedAt ? [{ ...snapshot.preferences, userId }] : [];
      write({
        shifts: [
          ...memory.shifts.filter((shift) => !mineShift(shift)),
          ...snapshot.shifts.map((shift) => ({ ...presentShift(shift), userId })),
        ],
        entries: [
          ...memory.entries.filter((entry) => !mineEntry(entry)),
          ...snapshot.entries.map((entry) => ({ ...entry, userId })),
        ],
        rules: [
          ...memory.rules.filter((rule) => rule.userId !== userId),
          ...(snapshot.tipOutRules ?? []).map((rule) => ({ ...rule, userId })),
        ],
        pools: [
          ...memory.pools.filter((pool) => pool.userId !== userId),
          ...(snapshot.dayPools ?? []).map((pool) => ({ ...pool, userId })),
        ],
        preferences: [...memory.preferences.filter((item) => item.userId !== userId), ...preferences],
      });
    },
    async clearAll() {
      const memory = read();
      write({
        shifts: memory.shifts.filter((shift) => !mineShift(shift)),
        entries: memory.entries.filter((entry) => !mineEntry(entry)),
        rules: memory.rules.filter((rule) => rule.userId !== userId),
        pools: memory.pools.filter((pool) => pool.userId !== userId),
        preferences: memory.preferences.filter((item) => item.userId !== userId),
      });
    },
    async listTipOutRules() {
      return read()
        .rules.filter((rule) => rule.userId === userId)
        .map(({ userId: _userId, ...rule }) => rule)
        .sort((left, right) => left.sortOrder - right.sortOrder);
    },
    async saveTipOutRules(rules) {
      const now = new Date().toISOString();
      const stored = normalizeRules(rules, now).map((rule) => ({ ...rule, userId }));
      assertTipOutRules(stored);
      const memory = read();
      const current = memory.preferences.find((item) => item.userId === userId);
      const preferences: StoredPreferences = {
        weekStartsOn: current?.weekStartsOn ?? 0,
        rulesConfigured: true,
        updatedAt: now,
        userId,
      };
      write({
        ...memory,
        rules: [...memory.rules.filter((rule) => rule.userId !== userId), ...stored],
        preferences: [...memory.preferences.filter((item) => item.userId !== userId), preferences],
      });
      return stored.map(({ userId: _userId, ...rule }) => rule);
    },
    async listDayPools() {
      return read()
        .pools.filter((pool) => pool.userId === userId)
        .map(({ userId: _userId, ...pool }) => pool)
        .sort((left, right) => (left.date < right.date ? 1 : -1));
    },
    async saveDayPool(input) {
      assertPool(input);
      const now = new Date().toISOString();
      const memory = read();
      const index = memory.pools.findIndex((pool) => pool.userId === userId && pool.date === input.date);
      const current = index >= 0 ? memory.pools[index] : null;
      const pool: StoredPool = {
        id: current?.id ?? dayPoolId(userId, input.date),
        date: input.date,
        pooled: input.pooled,
        shareCents: input.shareCents,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
        userId,
      };
      const pools = memory.pools.slice();
      if (index >= 0) pools[index] = pool;
      else pools.push(pool);
      write({ ...memory, pools });
      const { userId: _userId, ...rest } = pool;
      return rest;
    },
    async getPreferences() {
      const stored = read().preferences.find((item) => item.userId === userId);
      if (!stored) return defaultPreferences();
      const { userId: _userId, ...rest } = stored;
      return rest;
    },
    async savePreferences(input) {
      const memory = read();
      const current = memory.preferences.find((item) => item.userId === userId);
      const next: StoredPreferences = {
        weekStartsOn: input.weekStartsOn ?? current?.weekStartsOn ?? 0,
        rulesConfigured: input.rulesConfigured ?? current?.rulesConfigured ?? false,
        updatedAt: new Date().toISOString(),
        userId,
      };
      assertPreferences(next);
      write({
        ...memory,
        preferences: [...memory.preferences.filter((item) => item.userId !== userId), next],
      });
      const { userId: _userId, ...rest } = next;
      return rest;
    },
  };

  function saveEntry(id: string | null, input: NewTipEntry): TipEntry {
    assertEntry(input);
    const now = new Date().toISOString();
    const memory = read();
    if (!id) {
      const entry: StoredEntry = {
        id: createId(),
        ...input,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
        userId,
      };
      write({ ...memory, entries: [...memory.entries, entry] });
      return stripEntry(entry);
    }
    const index = memory.entries.findIndex((entry) => entry.id === id && mineEntry(entry));
    if (index < 0) throw new Error("That check is no longer on this device.");
    const current = memory.entries[index];
    if (!current) throw new Error("That check is no longer on this device.");
    const next: StoredEntry = {
      ...current,
      ...input,
      notes: input.notes.trim(),
      updatedAt: now,
      userId,
    };
    const entries = memory.entries.slice();
    entries[index] = next;
    write({ ...memory, entries });
    return stripEntry(next);
  }
}

function storedEntry(shiftId: string, input: ShiftReviewEntry, now: string, userId: string): StoredEntry {
  const entry: StoredEntry = {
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
    userId,
  };
  assertEntry(entry);
  return entry;
}

function readShift(value: unknown): StoredShift | null {
  if (!value || typeof value !== "object") return null;
  const shift = value as Partial<StoredShift>;
  if (typeof shift.id !== "string" || typeof shift.date !== "string") return null;
  const stored = presentShift(shift as StoredShift);
  return { ...stored, userId: typeof shift.userId === "string" && shift.userId.length > 0 ? shift.userId : null };
}

function readRule(value: unknown): StoredRule | null {
  if (!value || typeof value !== "object") return null;
  const rule = value as Partial<StoredRule>;
  if (typeof rule.id !== "string" || !rule.role || !isRole(rule.role)) return null;
  return {
    id: rule.id,
    role: rule.role,
    label: typeof rule.label === "string" ? rule.label : rule.role,
    kind: rule.kind === "flat" ? "flat" : "percent",
    percentBps: typeof rule.percentBps === "number" ? rule.percentBps : 0,
    categories: Array.isArray(rule.categories) ? rule.categories.filter((item): item is string => typeof item === "string") : [],
    flatCents: typeof rule.flatCents === "number" ? rule.flatCents : 0,
    sortOrder: typeof rule.sortOrder === "number" ? rule.sortOrder : 0,
    createdAt: typeof rule.createdAt === "string" ? rule.createdAt : "",
    updatedAt: typeof rule.updatedAt === "string" ? rule.updatedAt : "",
    userId: typeof rule.userId === "string" && rule.userId.length > 0 ? rule.userId : null,
  };
}

function readPool(value: unknown): StoredPool | null {
  if (!value || typeof value !== "object") return null;
  const pool = value as Partial<StoredPool>;
  if (typeof pool.id !== "string" || typeof pool.date !== "string") return null;
  return {
    id: pool.id,
    date: pool.date,
    pooled: Boolean(pool.pooled),
    shareCents: typeof pool.shareCents === "number" ? pool.shareCents : 0,
    createdAt: typeof pool.createdAt === "string" ? pool.createdAt : "",
    updatedAt: typeof pool.updatedAt === "string" ? pool.updatedAt : "",
    userId: typeof pool.userId === "string" && pool.userId.length > 0 ? pool.userId : null,
  };
}

function readPreferences(value: unknown): StoredPreferences | null {
  if (!value || typeof value !== "object") return null;
  const prefs = value as Partial<StoredPreferences>;
  const week = prefs.weekStartsOn;
  return {
    weekStartsOn: typeof week === "number" && week >= 0 && week <= 6 ? week : 0,
    rulesConfigured: Boolean(prefs.rulesConfigured),
    updatedAt: typeof prefs.updatedAt === "string" ? prefs.updatedAt : "",
    userId: typeof prefs.userId === "string" && prefs.userId.length > 0 ? prefs.userId : null,
  };
}

function readEntry(value: unknown): StoredEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Partial<StoredEntry>;
  if (typeof entry.id !== "string") return null;
  return { ...(entry as StoredEntry), userId: typeof entry.userId === "string" && entry.userId.length > 0 ? entry.userId : null };
}

import type { WeekStartsOn } from "@/data/dates";
import type { LocalStore } from "@/data/localStore";
import { createId } from "@/data/ids";
import type { TillRepository } from "@/data/repository";
import { createMemorySyncStore } from "@/data/sync/state";
import { readTipOuts, type NewServiceDay, type NewTipEntry, type ServiceDay, type Shift, type TipEntry, type TipEntryListItem, type TillSnapshot } from "@/data/types";
import { assertDay, assertEntry, assertShift } from "@/data/validate";

const STORAGE_KEY = "till.v1";
const WEEK_KEY = "till.week.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem"> | null;

type StoredShift = Shift & { userId: string | null };
type StoredEntry = TipEntry & { userId: string | null };
type StoredDay = ServiceDay & { userId: string | null };

type Memory = {
  shifts: StoredShift[];
  entries: StoredEntry[];
  days: StoredDay[];
};

function empty(): Memory {
  return { shifts: [], entries: [], days: [] };
}

function emptySnapshot(): TillSnapshot {
  return { shifts: [], entries: [], days: [] };
}

function stripShift(shift: StoredShift): Shift {
  const { userId: _userId, ...rest } = shift;
  return { ...rest, tipOuts: readTipOuts(rest.tipOuts) };
}

function stripEntry(entry: StoredEntry): TipEntry {
  const { userId: _userId, ...rest } = entry;
  return rest;
}

function stripDay(day: StoredDay): ServiceDay {
  const { userId: _userId, ...rest } = day;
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

function sortDays(days: ServiceDay[]): ServiceDay[] {
  return [...days].sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : 0));
}

function loadMemory(storage: StorageLike): Memory {
  if (!storage) return empty();
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return empty();
  try {
    const parsed = JSON.parse(raw) as { shifts?: unknown; entries?: unknown; days?: unknown };
    return {
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts.map(readShift).filter((shift): shift is StoredShift => shift !== null) : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries.map(readEntry).filter((entry): entry is StoredEntry => entry !== null) : [],
      days: Array.isArray(parsed.days) ? parsed.days.map(readDay).filter((day): day is StoredDay => day !== null) : [],
    };
  } catch {
    return empty();
  }
}

function saveMemory(storage: StorageLike, memory: Memory) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(memory));
}

function readWeekMap(storage: StorageLike): Record<string, WeekStartsOn> {
  if (!storage) return {};
  const raw = storage.getItem(WEEK_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const map: Record<string, WeekStartsOn> = {};
    for (const [userId, value] of Object.entries(parsed)) {
      if (value === 0 || value === 1) map[userId] = value;
    }
    return map;
  } catch {
    return {};
  }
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
      const days = memory.days.filter((day) => day.userId == null);
      if (shifts.length === 0 && entries.length === 0 && days.length === 0) return emptySnapshot();
      memory = {
        shifts: memory.shifts.map((shift) => (shift.userId == null ? { ...shift, userId } : shift)),
        entries: memory.entries.map((entry) => (entry.userId == null ? { ...entry, userId } : entry)),
        days: memory.days.map((day) => (day.userId == null ? { ...day, userId } : day)),
      };
      persist();
      return { shifts: shifts.map(stripShift), entries: entries.map(stripEntry), days: days.map(stripDay) };
    },
    syncStore: createMemorySyncStore(storage),
    async getWeekStartsOn(userId) {
      return readWeekMap(storage)[userId] ?? 0;
    },
    async setWeekStartsOn(userId, value) {
      const map = readWeekMap(storage);
      map[userId] = value;
      storage?.setItem(WEEK_KEY, JSON.stringify(map));
    },
  };
}

function createScopedRepository(read: () => Memory, write: (memory: Memory) => void, userId: string): TillRepository {
  const mineShift = (shift: StoredShift) => shift.userId === userId;
  const mineEntry = (entry: StoredEntry) => entry.userId === userId;
  const mineDay = (day: StoredDay) => day.userId === userId;

  return {
    async listShifts() {
      return sortShifts(read().shifts.filter(mineShift).map(stripShift));
    },
    async getShift(id) {
      const shift = read().shifts.find((item) => item.id === id && mineShift(item));
      return shift ? stripShift(shift) : null;
    },
    async createShift(input) {
      const tipOuts = assertShift(input);
      const now = new Date().toISOString();
      const shift: StoredShift = {
        id: createId(),
        ...input,
        tipOuts,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
        userId,
      };
      const memory = read();
      write({ ...memory, shifts: [...memory.shifts, shift] });
      return stripShift(shift);
    },
    async updateShift(id, input) {
      const tipOuts = assertShift(input);
      const memory = read();
      const index = memory.shifts.findIndex((shift) => shift.id === id && mineShift(shift));
      if (index < 0) throw new Error("That shift is no longer on this device.");
      const current = memory.shifts[index];
      if (!current) throw new Error("That shift is no longer on this device.");
      const next: StoredShift = {
        ...current,
        ...input,
        tipOuts,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        updatedAt: new Date().toISOString(),
        userId,
      };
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
    async listDays() {
      return sortDays(read().days.filter(mineDay).map(stripDay));
    },
    async getDay(date) {
      const day = read().days.find((item) => item.date === date && mineDay(item));
      return day ? stripDay(day) : null;
    },
    async saveDay(input) {
      return saveServiceDay(input);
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
      write({
        shifts: [
          ...memory.shifts.filter((shift) => !mineShift(shift)),
          ...snapshot.shifts.map((shift) => ({ ...shift, tipOuts: readTipOuts(shift.tipOuts), userId })),
        ],
        entries: [
          ...memory.entries.filter((entry) => !mineEntry(entry)),
          ...snapshot.entries.map((entry) => ({ ...entry, userId })),
        ],
        days: [
          ...memory.days.filter((day) => !mineDay(day)),
          ...(snapshot.days ?? []).map((day) => ({ ...day, userId })),
        ],
      });
    },
    async clearAll() {
      const memory = read();
      write({
        shifts: memory.shifts.filter((shift) => !mineShift(shift)),
        entries: memory.entries.filter((entry) => !mineEntry(entry)),
        days: memory.days.filter((day) => !mineDay(day)),
      });
    },
  };

  function saveServiceDay(input: NewServiceDay): ServiceDay {
    assertDay(input);
    const now = new Date().toISOString();
    const memory = read();
    const index = memory.days.findIndex((day) => day.date === input.date && mineDay(day));
    const current = index >= 0 ? memory.days[index] : null;
    const next: StoredDay = {
      id: current?.id ?? `${userId}:${input.date}`,
      date: input.date,
      pooled: input.pooled,
      pooledShareCents: input.pooledShareCents,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
      userId,
    };
    const days = memory.days.slice();
    if (index >= 0) days[index] = next;
    else days.push(next);
    write({ ...memory, days });
    return stripDay(next);
  }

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

function readShift(value: unknown): StoredShift | null {
  if (!value || typeof value !== "object") return null;
  const shift = value as Partial<StoredShift>;
  if (typeof shift.id !== "string" || typeof shift.date !== "string") return null;
  return {
    ...(shift as StoredShift),
    tipOuts: readTipOuts(shift.tipOuts),
    userId: typeof shift.userId === "string" && shift.userId.length > 0 ? shift.userId : null,
  };
}

function readEntry(value: unknown): StoredEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Partial<StoredEntry>;
  if (typeof entry.id !== "string") return null;
  return { ...(entry as StoredEntry), userId: typeof entry.userId === "string" && entry.userId.length > 0 ? entry.userId : null };
}

function readDay(value: unknown): StoredDay | null {
  if (!value || typeof value !== "object") return null;
  const day = value as Partial<StoredDay>;
  if (typeof day.id !== "string" || typeof day.date !== "string") return null;
  if (typeof day.pooled !== "boolean") return null;
  if (typeof day.pooledShareCents !== "number" || !Number.isInteger(day.pooledShareCents) || day.pooledShareCents < 0) return null;
  return {
    id: day.id,
    date: day.date,
    pooled: day.pooled,
    pooledShareCents: day.pooledShareCents,
    createdAt: typeof day.createdAt === "string" ? day.createdAt : day.date,
    updatedAt: typeof day.updatedAt === "string" ? day.updatedAt : day.date,
    userId: typeof day.userId === "string" && day.userId.length > 0 ? day.userId : null,
  };
}

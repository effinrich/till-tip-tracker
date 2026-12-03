import type { LocalStore } from "@/data/localStore";
import { createId } from "@/data/ids";
import type { TillRepository } from "@/data/repository";
import { createMemorySyncStore } from "@/data/sync/state";
import type { NewTipEntry, Shift, TipEntry, TipEntryListItem, TillSnapshot } from "@/data/types";
import { assertEntry, assertShift } from "@/data/validate";

const STORAGE_KEY = "till.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem"> | null;

type StoredShift = Shift & { userId: string | null };
type StoredEntry = TipEntry & { userId: string | null };

type Memory = {
  shifts: StoredShift[];
  entries: StoredEntry[];
};

function empty(): Memory {
  return { shifts: [], entries: [] };
}

function stripShift(shift: StoredShift): Shift {
  const { userId: _userId, ...rest } = shift;
  return rest;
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
    const parsed = JSON.parse(raw) as { shifts?: unknown; entries?: unknown };
    return {
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts.map(readShift).filter((shift): shift is StoredShift => shift !== null) : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries.map(readEntry).filter((entry): entry is StoredEntry => entry !== null) : [],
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
      const shift: StoredShift = {
        id: createId(),
        ...input,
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
      assertShift(input);
      const memory = read();
      const index = memory.shifts.findIndex((shift) => shift.id === id && mineShift(shift));
      if (index < 0) throw new Error("That shift is no longer on this device.");
      const current = memory.shifts[index];
      if (!current) throw new Error("That shift is no longer on this device.");
      const next: StoredShift = {
        ...current,
        ...input,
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
      write({
        shifts: [
          ...memory.shifts.filter((shift) => !mineShift(shift)),
          ...snapshot.shifts.map((shift) => ({ ...shift, userId })),
        ],
        entries: [
          ...memory.entries.filter((entry) => !mineEntry(entry)),
          ...snapshot.entries.map((entry) => ({ ...entry, userId })),
        ],
      });
    },
    async clearAll() {
      const memory = read();
      write({
        shifts: memory.shifts.filter((shift) => !mineShift(shift)),
        entries: memory.entries.filter((entry) => !mineEntry(entry)),
      });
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

function readShift(value: unknown): StoredShift | null {
  if (!value || typeof value !== "object") return null;
  const shift = value as Partial<StoredShift>;
  if (typeof shift.id !== "string" || typeof shift.date !== "string") return null;
  return { ...(shift as StoredShift), userId: typeof shift.userId === "string" && shift.userId.length > 0 ? shift.userId : null };
}

function readEntry(value: unknown): StoredEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Partial<StoredEntry>;
  if (typeof entry.id !== "string") return null;
  return { ...(entry as StoredEntry), userId: typeof entry.userId === "string" && entry.userId.length > 0 ? entry.userId : null };
}

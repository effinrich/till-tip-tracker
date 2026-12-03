import { createId } from "@/data/ids";
import type { TillRepository } from "@/data/repository";
import type { NewTipEntry, Shift, TipEntry, TipEntryListItem } from "@/data/types";
import { assertEntry, assertShift } from "@/data/validate";

const STORAGE_KEY = "till.v1";

type Memory = {
  shifts: Shift[];
  entries: TipEntry[];
};

function empty(): Memory {
  return { shifts: [], entries: [] };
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

/**
 * JSON document store. Used when SQLite's web build cannot open, and as the
 * shape a future sync client would exchange.
 */
export function createLocalRepository(storage: Pick<Storage, "getItem" | "setItem"> | null): TillRepository {
  let memory: Memory = empty();
  if (storage) {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Memory;
        memory = {
          shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
          entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        };
      } catch {
        memory = empty();
      }
    }
  }

  const persist = () => {
    storage?.setItem(STORAGE_KEY, JSON.stringify(memory));
  };

  return {
    async listShifts() {
      return sortShifts(memory.shifts);
    },
    async getShift(id) {
      return memory.shifts.find((shift) => shift.id === id) ?? null;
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
      memory.shifts.push(shift);
      persist();
      return shift;
    },
    async updateShift(id, input) {
      assertShift(input);
      const index = memory.shifts.findIndex((shift) => shift.id === id);
      if (index < 0) throw new Error("That shift is no longer on this device.");
      const current = memory.shifts[index];
      if (!current) throw new Error("That shift is no longer on this device.");
      const next: Shift = {
        ...current,
        ...input,
        venue: input.venue.trim(),
        notes: input.notes.trim(),
        updatedAt: new Date().toISOString(),
      };
      memory.shifts[index] = next;
      persist();
      return next;
    },
    async deleteShift(id) {
      memory.shifts = memory.shifts.filter((shift) => shift.id !== id);
      memory.entries = memory.entries.map((entry) => (entry.shiftId === id ? { ...entry, shiftId: null } : entry));
      persist();
    },
    async listEntries() {
      return [...memory.entries]
        .sort((left, right) => (left.occurredAt < right.occurredAt ? 1 : -1))
        .map(withoutReceipt);
    },
    async getEntry(id) {
      return memory.entries.find((entry) => entry.id === id) ?? null;
    },
    async createEntry(input) {
      return saveEntry(null, input);
    },
    async updateEntry(id, input) {
      return saveEntry(id, input);
    },
    async deleteEntry(id) {
      memory.entries = memory.entries.filter((entry) => entry.id !== id);
      persist();
    },
    async replaceAll(snapshot) {
      memory = {
        shifts: snapshot.shifts.map((shift) => ({ ...shift })),
        entries: snapshot.entries.map((entry) => ({ ...entry })),
      };
      persist();
    },
    async clearAll() {
      memory = empty();
      persist();
    },
  };

  function saveEntry(id: string | null, input: NewTipEntry): TipEntry {
    assertEntry(input);
    const now = new Date().toISOString();
    if (!id) {
      const entry: TipEntry = {
        id: createId(),
        ...input,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      memory.entries.push(entry);
      persist();
      return entry;
    }
    const index = memory.entries.findIndex((entry) => entry.id === id);
    if (index < 0) throw new Error("That check is no longer on this device.");
    const current = memory.entries[index];
    if (!current) throw new Error("That check is no longer on this device.");
    const next: TipEntry = {
      ...current,
      ...input,
      notes: input.notes.trim(),
      updatedAt: now,
    };
    memory.entries[index] = next;
    persist();
    return next;
  }
}

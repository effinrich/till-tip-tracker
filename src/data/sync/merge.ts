import type { ServiceDay, Shift, TillSnapshot, TipEntry } from "@/data/types";

export type MergeOptions = {
  /** When true, local rows missing from the remote book are dropped unless they are kept or pending. */
  dropLocalOnly: boolean;
  keepShiftIds: string[];
  keepEntryIds: string[];
  keepDayDates: string[];
  deletedShiftIds: string[];
  deletedEntryIds: string[];
  deletedDayDates: string[];
  pendingShiftIds: string[];
  pendingEntryIds: string[];
  pendingDayDates: string[];
};

export function isNewer(left: string, right: string): boolean {
  const a = Date.parse(left);
  const b = Date.parse(right);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return a > b;
}

export function mergeBooks(local: TillSnapshot, remote: TillSnapshot, options: MergeOptions): TillSnapshot {
  const shifts = mergeShifts(local.shifts, remote.shifts, options);
  const shiftIds = new Set(shifts.map((shift) => shift.id));
  const entries = mergeEntries(local.entries, remote.entries, options).map((entry) =>
    entry.shiftId && !shiftIds.has(entry.shiftId) ? { ...entry, shiftId: null } : entry,
  );
  const days = mergeDays(local.days ?? [], remote.days ?? [], options);
  return { shifts, entries, days };
}

function mergeShifts(local: Shift[], remote: Shift[], options: MergeOptions): Shift[] {
  const deleted = new Set(options.deletedShiftIds);
  const pending = new Set(options.pendingShiftIds);
  const keep = new Set(options.keepShiftIds);
  const localById = new Map(local.map((shift) => [shift.id, shift]));
  const seen = new Set<string>();
  const result: Shift[] = [];

  for (const remoteShift of remote) {
    if (deleted.has(remoteShift.id)) continue;
    seen.add(remoteShift.id);
    const localShift = localById.get(remoteShift.id);
    if (localShift && (pending.has(remoteShift.id) || isNewer(localShift.updatedAt, remoteShift.updatedAt))) {
      result.push({ ...localShift });
    } else {
      result.push({ ...remoteShift });
    }
  }

  for (const localShift of local) {
    if (seen.has(localShift.id) || deleted.has(localShift.id)) continue;
    if (keep.has(localShift.id) || pending.has(localShift.id) || !options.dropLocalOnly) {
      result.push({ ...localShift });
    }
  }

  return result;
}

function mergeDays(local: ServiceDay[], remote: ServiceDay[], options: MergeOptions): ServiceDay[] {
  const deleted = new Set(options.deletedDayDates);
  const pending = new Set(options.pendingDayDates);
  const keep = new Set(options.keepDayDates);
  const localByDate = new Map(local.map((day) => [day.date, day]));
  const seen = new Set<string>();
  const result: ServiceDay[] = [];

  for (const remoteDay of remote) {
    if (deleted.has(remoteDay.date)) continue;
    seen.add(remoteDay.date);
    const localDay = localByDate.get(remoteDay.date);
    if (localDay && (pending.has(remoteDay.date) || isNewer(localDay.updatedAt, remoteDay.updatedAt))) {
      result.push({ ...localDay });
    } else {
      result.push({ ...remoteDay });
    }
  }

  for (const localDay of local) {
    if (seen.has(localDay.date) || deleted.has(localDay.date)) continue;
    if (keep.has(localDay.date) || pending.has(localDay.date) || !options.dropLocalOnly) {
      result.push({ ...localDay });
    }
  }

  return result;
}

function mergeEntries(local: TipEntry[], remote: TipEntry[], options: MergeOptions): TipEntry[] {
  const deleted = new Set(options.deletedEntryIds);
  const pending = new Set(options.pendingEntryIds);
  const keep = new Set(options.keepEntryIds);
  const localById = new Map(local.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();
  const result: TipEntry[] = [];

  for (const remoteEntry of remote) {
    if (deleted.has(remoteEntry.id)) continue;
    seen.add(remoteEntry.id);
    const localEntry = localById.get(remoteEntry.id);
    if (localEntry && (pending.has(remoteEntry.id) || isNewer(localEntry.updatedAt, remoteEntry.updatedAt))) {
      result.push({ ...localEntry });
    } else {
      result.push({ ...remoteEntry });
    }
  }

  for (const localEntry of local) {
    if (seen.has(localEntry.id) || deleted.has(localEntry.id)) continue;
    if (keep.has(localEntry.id) || pending.has(localEntry.id) || !options.dropLocalOnly) {
      result.push({ ...localEntry });
    }
  }

  return result;
}

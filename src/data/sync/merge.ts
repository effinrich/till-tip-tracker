import type { DayPool, Preferences, Shift, TillSnapshot, TipEntry, TipOutRule } from "@/data/types";

export type MergeOptions = {
  /** When true, local rows missing from the remote book are dropped unless they are kept or pending. */
  dropLocalOnly: boolean;
  keepShiftIds: string[];
  keepEntryIds: string[];
  deletedShiftIds: string[];
  deletedEntryIds: string[];
  pendingShiftIds: string[];
  pendingEntryIds: string[];
  pendingPoolIds?: string[];
  deletedPoolIds?: string[];
  rulesPending?: boolean;
  preferencesPending?: boolean;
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
  return {
    shifts,
    entries,
    tipOutRules: mergeRules(local.tipOutRules ?? [], remote.tipOutRules ?? [], options),
    dayPools: mergePools(local.dayPools ?? [], remote.dayPools ?? [], options),
    preferences: mergePreferences(local.preferences ?? null, remote.preferences ?? null, options),
  };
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

function mergeRules(local: TipOutRule[], remote: TipOutRule[], options: MergeOptions): TipOutRule[] {
  if (options.rulesPending) return local.map((rule) => ({ ...rule }));
  return mergeByStamp(local, remote, options.dropLocalOnly);
}

function mergePools(local: DayPool[], remote: DayPool[], options: MergeOptions): DayPool[] {
  return mergeByStamp(local, remote, options.dropLocalOnly, new Set(options.pendingPoolIds ?? []), new Set(options.deletedPoolIds ?? []));
}

function mergePreferences(local: Preferences | null, remote: Preferences | null, options: MergeOptions): Preferences | null {
  if (options.preferencesPending && local?.updatedAt) return { ...local };
  if (!local?.updatedAt) return remote?.updatedAt ? { ...remote } : null;
  if (!remote?.updatedAt) return options.dropLocalOnly ? null : { ...local };
  return isNewer(local.updatedAt, remote.updatedAt) ? { ...local } : { ...remote };
}

function mergeByStamp<T extends { id: string; updatedAt: string }>(
  local: T[],
  remote: T[],
  dropLocalOnly: boolean,
  pending: Set<string> = new Set(),
  deleted: Set<string> = new Set(),
): T[] {
  const localById = new Map(local.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const result: T[] = [];
  for (const remoteItem of remote) {
    if (deleted.has(remoteItem.id)) continue;
    seen.add(remoteItem.id);
    const localItem = localById.get(remoteItem.id);
    if (localItem && (pending.has(remoteItem.id) || isNewer(localItem.updatedAt, remoteItem.updatedAt))) result.push({ ...localItem });
    else result.push({ ...remoteItem });
  }
  for (const localItem of local) {
    if (seen.has(localItem.id) || deleted.has(localItem.id)) continue;
    if (pending.has(localItem.id) || !dropLocalOnly) result.push({ ...localItem });
  }
  return result;
}

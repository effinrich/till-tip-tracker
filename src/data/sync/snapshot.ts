import type { TillRepository } from "@/data/repository";
import type { TillSnapshot, TipEntry } from "@/data/types";

export async function readSnapshot(repo: TillRepository): Promise<TillSnapshot> {
  const shifts = await repo.listShifts();
  const listed = await repo.listEntries();
  const entries: TipEntry[] = [];
  for (const item of listed) {
    const entry = await repo.getEntry(item.id);
    if (entry) entries.push(entry);
  }
  const preferences = await repo.getPreferences();
  return {
    shifts,
    entries,
    tipOutRules: await repo.listTipOutRules(),
    dayPools: await repo.listDayPools(),
    preferences: preferences.updatedAt ? preferences : null,
  };
}

export function sameSnapshot(left: TillSnapshot, right: TillSnapshot): boolean {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function canonical(snapshot: TillSnapshot): TillSnapshot {
  return {
    shifts: [...snapshot.shifts].sort((a, b) => a.id.localeCompare(b.id)),
    entries: [...snapshot.entries].sort((a, b) => a.id.localeCompare(b.id)),
    tipOutRules: [...(snapshot.tipOutRules ?? [])].sort((a, b) => a.id.localeCompare(b.id)),
    dayPools: [...(snapshot.dayPools ?? [])].sort((a, b) => a.id.localeCompare(b.id)),
    preferences: snapshot.preferences?.updatedAt ? snapshot.preferences : null,
  };
}

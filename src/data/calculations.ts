import { dayRange, endOfMonth, endOfWeek, localDateString, startOfMonth, startOfWeek, type TimeRange } from "@/data/dates";
import { tipRatio } from "@/data/money";
import type { Shift, TipEntryListItem } from "@/data/types";

export type Summary = {
  tipCents: number;
  cashTipCents: number;
  cardTipCents: number;
  salesCents: number;
  tipRate: number | null;
  checkCount: number;
  hours: number | null;
  hourlyCents: number | null;
};

export function entryTips(entry: { cashTipCents: number; cardTipCents: number }): number {
  return entry.cashTipCents + entry.cardTipCents;
}

export function summarize(entries: TipEntryListItem[], hours: number | null): Summary {
  const tipCents = entries.reduce((sum, entry) => sum + entryTips(entry), 0);
  const cashTipCents = entries.reduce((sum, entry) => sum + entry.cashTipCents, 0);
  const cardTipCents = entries.reduce((sum, entry) => sum + entry.cardTipCents, 0);
  const salesCents = entries.reduce((sum, entry) => sum + entry.salesCents, 0);
  const safeHours = hours != null && hours > 0 ? hours : null;
  return {
    tipCents,
    cashTipCents,
    cardTipCents,
    salesCents,
    tipRate: tipRatio(tipCents, salesCents),
    checkCount: entries.length,
    hours: safeHours,
    hourlyCents: safeHours ? Math.round(tipCents / safeHours) : null,
  };
}

export function shiftInterval(shift: Shift, now: Date): TimeRange {
  const [year, month, day] = shift.date.split("-").map(Number);
  const start = new Date(year, (month ?? 1) - 1, day ?? 1);
  start.setTime(start.getTime() + shift.startMinutes * 60_000);
  const end = new Date(start.getTime());
  if (shift.endMinutes == null) {
    const endTime = Math.max(start.getTime(), now.getTime());
    end.setTime(endTime);
  } else {
    end.setTime(new Date(year, (month ?? 1) - 1, day ?? 1).getTime() + shift.endMinutes * 60_000);
  }
  return { start, end };
}

export function shiftHours(shift: Shift, now: Date): number {
  const interval = shiftInterval(shift, now);
  return Math.max(0, (interval.end.getTime() - interval.start.getTime()) / 3_600_000);
}

export function overlapHours(shift: Shift, range: TimeRange, now: Date): number {
  const interval = shiftInterval(shift, now);
  const start = Math.max(interval.start.getTime(), range.start.getTime());
  const end = Math.min(interval.end.getTime(), range.end.getTime());
  if (end <= start) return 0;
  return (end - start) / 3_600_000;
}

export function entriesInRange(entries: TipEntryListItem[], range: TimeRange): TipEntryListItem[] {
  const start = range.start.getTime();
  const end = range.end.getTime();
  return entries.filter((entry) => {
    const time = new Date(entry.occurredAt).getTime();
    return time >= start && time <= end;
  });
}

export function periodRange(mode: "day" | "week" | "month", cursor: string): TimeRange {
  if (mode === "day") return dayRange(cursor);
  if (mode === "week") {
    const start = dayRange(startOfWeek(cursor)).start;
    const end = dayRange(endOfWeek(cursor)).end;
    return { start, end };
  }
  const start = dayRange(startOfMonth(cursor)).start;
  const end = dayRange(endOfMonth(cursor)).end;
  return { start, end };
}

export function hoursInRange(shifts: Shift[], range: TimeRange, now: Date): number {
  const hours = shifts.reduce((sum, shift) => sum + overlapHours(shift, range, now), 0);
  return hours > 0 ? hours : 0;
}

export function summarizeRange(entries: TipEntryListItem[], shifts: Shift[], range: TimeRange, now: Date): Summary {
  const included = entriesInRange(entries, range);
  const hours = hoursInRange(shifts, range, now);
  return summarize(included, hours > 0 ? hours : null);
}

export function summarizeShift(entries: TipEntryListItem[], shift: Shift, now: Date): Summary {
  const included = entries.filter((entry) => entry.shiftId === shift.id);
  return summarize(included, shiftHours(shift, now));
}

export function activeShift(shifts: Shift[], now: Date): Shift | null {
  const today = localDateString(now);
  return shifts.find((shift) => shift.endMinutes == null && shift.date === today) ?? shifts.find((shift) => shift.endMinutes == null) ?? null;
}

export function latestShift(shifts: Shift[]): Shift | null {
  return [...shifts].sort(compareShifts)[0] ?? null;
}

export function compareShifts(left: Shift, right: Shift): number {
  if (left.date !== right.date) return left.date < right.date ? 1 : -1;
  return right.startMinutes - left.startMinutes;
}

export function percentDelta(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return (current - previous) / previous;
}

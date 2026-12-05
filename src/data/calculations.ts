import { dayRange, eachDate, endOfMonth, endOfWeek, localDateString, rangesOverlap, startOfMonth, startOfWeek, type TimeRange } from "@/data/dates";
import { tipRatio } from "@/data/money";
import { tipOutTotal } from "@/data/tipOuts";
import type { DayPool, Shift, TipEntryListItem } from "@/data/types";

export type TakeHome = "net" | "share" | "mixed";

export type Summary = {
  /** Take-home used by totals: net tips, a pooled share, or a mix of both. */
  tipCents: number;
  grossTipCents: number;
  tipOutCents: number;
  cashTipCents: number;
  cardTipCents: number;
  salesCents: number;
  /** Gross tips divided by sales. */
  tipRate: number | null;
  checkCount: number;
  hours: number | null;
  hourlyCents: number | null;
  takeHome: TakeHome;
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
    grossTipCents: tipCents,
    tipOutCents: 0,
    cashTipCents,
    cardTipCents,
    salesCents,
    tipRate: tipRatio(tipCents, salesCents),
    checkCount: entries.length,
    hours: safeHours,
    hourlyCents: safeHours ? Math.round(tipCents / safeHours) : null,
    takeHome: "net",
  };
}

function shiftMeetsRange(shift: Shift, range: TimeRange, now: Date): boolean {
  const interval = shiftInterval(shift, now);
  return interval.start.getTime() < range.end.getTime() && range.start.getTime() < interval.end.getTime();
}

function withTakeHome(base: Summary, tipOutCents: number, shareCents: number | null, takeHome: TakeHome): Summary {
  const grossTipCents = base.grossTipCents;
  const net = grossTipCents - tipOutCents;
  const tipCents = shareCents ?? net;
  const safeHours = base.hours != null && base.hours > 0 ? base.hours : null;
  return {
    ...base,
    tipCents,
    grossTipCents,
    tipOutCents,
    tipRate: tipRatio(grossTipCents, base.salesCents),
    hourlyCents: safeHours ? Math.round(tipCents / safeHours) : null,
    takeHome,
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

export function periodRange(mode: "day" | "week" | "month", cursor: string, weekStartsOn = 0): TimeRange {
  if (mode === "day") return dayRange(cursor);
  if (mode === "week") {
    const start = dayRange(startOfWeek(cursor, weekStartsOn)).start;
    const end = dayRange(endOfWeek(cursor, weekStartsOn)).end;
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

export function summarizeRange(
  entries: TipEntryListItem[],
  shifts: Shift[],
  range: TimeRange,
  now: Date,
  pools: DayPool[] = [],
): Summary {
  if (range.end.getTime() < range.start.getTime()) {
    return summarize([], null);
  }
  const dates = eachDate(localDateString(range.start), localDateString(range.end));
  let grossTipCents = 0;
  let tipOutCents = 0;
  let cashTipCents = 0;
  let cardTipCents = 0;
  let salesCents = 0;
  let checkCount = 0;
  let takeHomeCents = 0;
  let pooledDays = 0;
  let plainDays = 0;

  for (const date of dates) {
    const day = dayRange(date);
    if (!rangesOverlap(day, range)) continue;
    const intersection = {
      start: new Date(Math.max(day.start.getTime(), range.start.getTime())),
      end: new Date(Math.min(day.end.getTime(), range.end.getTime())),
    };
    const dayEntries = entriesInRange(entries, intersection);
    const daySummary = summarize(dayEntries, null);
    const dayShifts = shifts.filter((shift) => shift.date === date && shiftMeetsRange(shift, intersection, now));
    const dayTipOut = dayShifts.reduce((sum, shift) => sum + tipOutTotal(shift.tipOuts), 0);
    const pool = pools.find((item) => item.date === date && item.pooled);
    const coversDay = range.start.getTime() <= day.start.getTime() && range.end.getTime() >= day.end.getTime();
    grossTipCents += daySummary.grossTipCents;
    tipOutCents += dayTipOut;
    cashTipCents += daySummary.cashTipCents;
    cardTipCents += daySummary.cardTipCents;
    salesCents += daySummary.salesCents;
    checkCount += daySummary.checkCount;
    if (pool && coversDay) {
      pooledDays += 1;
      takeHomeCents += pool.shareCents;
    } else {
      const net = daySummary.grossTipCents - dayTipOut;
      if (daySummary.checkCount > 0 || dayTipOut > 0 || dayShifts.length > 0) plainDays += 1;
      takeHomeCents += net;
    }
  }

  const hours = hoursInRange(shifts, range, now);
  const takeHome: TakeHome = pooledDays > 0 && plainDays > 0 ? "mixed" : pooledDays > 0 ? "share" : "net";
  const base = summarize([], hours > 0 ? hours : null);
  return withTakeHome(
    {
      ...base,
      grossTipCents,
      cashTipCents,
      cardTipCents,
      salesCents,
      checkCount,
      tipRate: tipRatio(grossTipCents, salesCents),
    },
    tipOutCents,
    takeHome === "net" ? null : takeHomeCents,
    takeHome,
  );
}

export function summarizeShift(entries: TipEntryListItem[], shift: Shift, now: Date): Summary {
  const included = entries.filter((entry) => entry.shiftId === shift.id);
  const base = summarize(included, shiftHours(shift, now));
  const netSales = shift.netSalesCents;
  const salesCents = netSales != null && netSales > 0 ? netSales : base.salesCents;
  return withTakeHome(
    { ...base, salesCents, tipRate: tipRatio(base.grossTipCents, salesCents) },
    tipOutTotal(shift.tipOuts),
    null,
    "net",
  );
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

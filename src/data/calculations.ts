import { dateOverlapsRange, dayRange, endOfMonth, endOfWeek, localDateString, startOfMonth, startOfWeek, type TimeRange, type WeekStartsOn } from "@/data/dates";
import { tipRatio } from "@/data/money";
import type { ServiceDay, Shift, TipEntryListItem, TipOut } from "@/data/types";

export type Summary = {
  /** Take-home tips: gross minus tip-out. Daily, weekly, and monthly totals use this. */
  tipCents: number;
  grossTipCents: number;
  tipOutCents: number;
  pooledShareCents: number;
  pooledDayCount: number;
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

export function tipOutTotal(tipOuts: TipOut[] | undefined): number {
  return (tipOuts ?? []).reduce((sum, item) => sum + item.amountCents, 0);
}

type SummaryParts = {
  grossTipCents: number;
  tipOutCents: number;
  pooledShareCents: number;
  pooledDayCount: number;
  cashTipCents: number;
  cardTipCents: number;
  salesCents: number;
  checkCount: number;
  hours: number | null;
};

function toSummary(parts: SummaryParts): Summary {
  const net = parts.grossTipCents - parts.tipOutCents;
  const safeHours = parts.hours != null && parts.hours > 0 ? parts.hours : null;
  return {
    tipCents: net,
    grossTipCents: parts.grossTipCents,
    tipOutCents: parts.tipOutCents,
    pooledShareCents: parts.pooledShareCents,
    pooledDayCount: parts.pooledDayCount,
    cashTipCents: parts.cashTipCents,
    cardTipCents: parts.cardTipCents,
    salesCents: parts.salesCents,
    tipRate: tipRatio(parts.grossTipCents, parts.salesCents),
    checkCount: parts.checkCount,
    hours: safeHours,
    hourlyCents: safeHours ? Math.round(net / safeHours) : null,
  };
}

export function summarize(entries: TipEntryListItem[], hours: number | null): Summary {
  const grossTipCents = entries.reduce((sum, entry) => sum + entryTips(entry), 0);
  return toSummary({
    grossTipCents,
    tipOutCents: 0,
    pooledShareCents: 0,
    pooledDayCount: 0,
    cashTipCents: entries.reduce((sum, entry) => sum + entry.cashTipCents, 0),
    cardTipCents: entries.reduce((sum, entry) => sum + entry.cardTipCents, 0),
    salesCents: entries.reduce((sum, entry) => sum + entry.salesCents, 0),
    checkCount: entries.length,
    hours,
  });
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

export function periodRange(mode: "day" | "week" | "month", cursor: string, weekStartsOn: WeekStartsOn = 0): TimeRange {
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

function shiftStartsInRange(shift: Shift, range: TimeRange): boolean {
  const start = shiftInterval(shift, new Date(0)).start.getTime();
  return start >= range.start.getTime() && start <= range.end.getTime();
}

/**
 * Range totals use net tips.
 * A pooled day contributes its share instead of check tips (sales and check count stay).
 * Tip-outs count on the shift whose start falls in the range, and still come out of a pooled share.
 */
export function summarizeRange(entries: TipEntryListItem[], shifts: Shift[], range: TimeRange, now: Date, days: ServiceDay[] = []): Summary {
  const included = entriesInRange(entries, range);
  const pooledDays = days.filter((day) => day.pooled && dateOverlapsRange(day.date, range));
  const pooledDates = new Set(pooledDays.map((day) => day.date));
  let checkTipCents = 0;
  let cashTipCents = 0;
  let cardTipCents = 0;
  let salesCents = 0;
  for (const entry of included) {
    salesCents += entry.salesCents;
    if (pooledDates.has(localDateString(new Date(entry.occurredAt)))) continue;
    checkTipCents += entryTips(entry);
    cashTipCents += entry.cashTipCents;
    cardTipCents += entry.cardTipCents;
  }
  const pooledShareCents = pooledDays.reduce((sum, day) => sum + day.pooledShareCents, 0);
  const tipOutCents = shifts.filter((shift) => shiftStartsInRange(shift, range)).reduce((sum, shift) => sum + tipOutTotal(shift.tipOuts), 0);
  const hours = hoursInRange(shifts, range, now);
  return toSummary({
    grossTipCents: checkTipCents + pooledShareCents,
    tipOutCents,
    pooledShareCents,
    pooledDayCount: pooledDays.length,
    cashTipCents,
    cardTipCents,
    salesCents,
    checkCount: included.length,
    hours: hours > 0 ? hours : null,
  });
}

export function summarizeShift(entries: TipEntryListItem[], shift: Shift, now: Date): Summary {
  const included = entries.filter((entry) => entry.shiftId === shift.id);
  const base = summarize(included, shiftHours(shift, now));
  const tipOutCents = tipOutTotal(shift.tipOuts);
  return toSummary({
    grossTipCents: base.grossTipCents,
    tipOutCents,
    pooledShareCents: 0,
    pooledDayCount: 0,
    cashTipCents: base.cashTipCents,
    cardTipCents: base.cardTipCents,
    salesCents: base.salesCents,
    checkCount: base.checkCount,
    hours: base.hours,
  });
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

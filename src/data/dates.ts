export type TimeRange = {
  start: Date;
  end: Date;
};

export function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function addDays(value: string, days: number): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + days);
  return localDateString(date);
}

export function addMonths(value: string, count: number): string {
  const date = parseLocalDate(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + count);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last));
  return localDateString(date);
}

/** 0 is Sunday, 1 is Monday. Weeks run seven days from that weekday. */
export type WeekStartsOn = 0 | 1;

export function startOfWeek(value: string, weekStartsOn: WeekStartsOn = 0): string {
  const date = parseLocalDate(value);
  const weekday = date.getDay();
  const delta = (weekday - weekStartsOn + 7) % 7;
  return addDays(value, -delta);
}

export function endOfWeek(value: string, weekStartsOn: WeekStartsOn = 0): string {
  return addDays(startOfWeek(value, weekStartsOn), 6);
}

export function startOfMonth(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

export function endOfMonth(value: string): string {
  const date = parseLocalDate(value);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return `${value.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

export function eachDate(start: string, endInclusive: string): string[] {
  const dates: string[] = [];
  let cursor = start;
  while (cursor <= endInclusive) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function dayRange(value: string): TimeRange {
  const start = parseLocalDate(value);
  const end = parseLocalDate(value);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function toIso(date: string, minutes: number): string {
  const parsed = parseLocalDate(date);
  parsed.setTime(parsed.getTime() + minutes * 60_000);
  return parsed.toISOString();
}

export function fromIso(iso: string): { date: string; minutes: number } {
  const date = new Date(iso);
  return {
    date: localDateString(date),
    minutes: date.getHours() * 60 + date.getMinutes(),
  };
}

export function minutesSince(date: string, now: Date): number {
  const start = parseLocalDate(date).getTime();
  return Math.max(0, Math.round((now.getTime() - start) / 60_000));
}

export function formatClock(totalMinutes: number): string {
  const dayOffset = Math.floor(totalMinutes / 1440);
  const minutes = ((totalMinutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const clock = `${hour12}:${minute.toString().padStart(2, "0")} ${suffix}`;
  return dayOffset > 0 ? `${clock}` : clock;
}

export function formatHours(hours: number): string {
  const totalMinutes = Math.max(0, Math.round(hours * 60));
  const whole = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (whole === 0) return `${minutes}m`;
  if (minutes === 0) return `${whole}h`;
  return `${whole}h ${minutes}m`;
}

export function formatLongDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

export function formatDayHeading(value: string): string {
  return parseLocalDate(value).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatWeekday(value: string): string {
  return parseLocalDate(value).toLocaleDateString("en-US", { weekday: "short" });
}

export function formatMonth(value: string): string {
  return parseLocalDate(value).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatRangeLabel(start: string, end: string): string {
  const left = parseLocalDate(start);
  const right = parseLocalDate(end);
  const sameMonth = left.getMonth() === right.getMonth() && left.getFullYear() === right.getFullYear();
  if (sameMonth) {
    const month = left.toLocaleDateString("en-US", { month: "short" });
    return `${month} ${left.getDate()} – ${right.getDate()}`;
  }
  const leftLabel = left.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const rightLabel = right.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${leftLabel} – ${rightLabel}`;
}

export function rangesOverlap(left: TimeRange, right: TimeRange): boolean {
  return left.start.getTime() <= right.end.getTime() && right.start.getTime() <= left.end.getTime();
}

export function dateOverlapsRange(date: string, range: TimeRange): boolean {
  return rangesOverlap(dayRange(date), range);
}

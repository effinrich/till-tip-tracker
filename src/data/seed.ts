import { addDays, localDateString, startOfWeek, toIso } from "@/data/dates";
import { createId } from "@/data/ids";
import type { NewTipEntry, Role, ServiceDay, Shift, TillSnapshot, TipEntry, TipOut } from "@/data/types";

type CheckTemplate = {
  plus: number;
  sales: number;
  ratio: number;
  cash?: number;
  note: string;
};

type DayPattern = {
  role: Role;
  venue: string;
  start: number;
  end: number;
  checks: CheckTemplate[];
};

const DINNER: DayPattern = {
  role: "server",
  venue: "The Copper Tap",
  start: 16 * 60,
  end: 23 * 60,
  checks: [
    { plus: 40, sales: 4200, ratio: 0.18, note: "Table 12" },
    { plus: 110, sales: 8600, ratio: 0.2, note: "6-top birthday" },
    { plus: 190, sales: 6400, ratio: 0, note: "Stiff" },
    { plus: 280, sales: 12400, ratio: 0.22, note: "Wine service" },
  ],
};

const BRUNCH: DayPattern = {
  role: "server",
  venue: "The Copper Tap",
  start: 11 * 60,
  end: 16 * 60,
  checks: [
    { plus: 30, sales: 3400, ratio: 0.18, note: "Two-top, window" },
    { plus: 90, sales: 7200, ratio: 0.2, cash: 800, note: "Regulars" },
    { plus: 160, sales: 5100, ratio: 0.18, note: "Patio 4" },
  ],
};

const BAR: DayPattern = {
  role: "bartender",
  venue: "Halden Room",
  start: 18 * 60,
  end: 24 * 60 + 30,
  checks: [
    { plus: 40, sales: 15600, ratio: 0.2, note: "Bar 8" },
    { plus: 120, sales: 8900, ratio: 0.18, note: "Booth 3" },
    { plus: 200, sales: 4300, ratio: 0.25, cash: 1075, note: "Regulars" },
    { plus: 280, sales: 11200, ratio: 0.2, note: "Birthday" },
  ],
};

const PATTERNS = [DINNER, BRUNCH, BAR];

const TODAY_CHECKS: CheckTemplate[] = [
  { plus: 40, sales: 3900, ratio: 800 / 3900, note: "Table 14" },
  { plus: 110, sales: 18600, ratio: 0.2, note: "Party of 8" },
  { plus: 190, sales: 9400, ratio: 2000 / 9400, cash: 2000, note: "Wine service" },
  { plus: 250, sales: 12100, ratio: 0.2, note: "Booth 3" },
];

function stamp(iso: string): Pick<Shift, "createdAt" | "updatedAt"> {
  return { createdAt: iso, updatedAt: iso };
}

function makeEntry(shift: Shift, template: CheckTemplate, now: Date): TipEntry | null {
  const minutes = shift.startMinutes + template.plus;
  const occurred = new Date(toIso(shift.date, minutes));
  if (shift.endMinutes == null && occurred.getTime() > now.getTime()) return null;
  const tip = Math.round(template.sales * template.ratio);
  const cash = Math.min(template.cash ?? 0, tip);
  const input: NewTipEntry = {
    shiftId: shift.id,
    occurredAt: occurred.toISOString(),
    salesCents: template.sales,
    cashTipCents: cash,
    cardTipCents: tip - cash,
    notes: template.note,
    ocrText: null,
    receiptBase64: null,
  };
  return {
    id: createId(),
    ...input,
    ...stamp(input.occurredAt),
  };
}

export function buildDemo(now = new Date()): TillSnapshot {
  const today = localDateString(now);
  const weekStart = startOfWeek(today);
  const first = addDays(weekStart, -3);
  const shifts: Shift[] = [];
  const entries: TipEntry[] = [];
  let day = first;
  let index = 0;

  while (day <= today) {
    const pattern = PATTERNS[index % PATTERNS.length] ?? DINNER;
    const isToday = day === today;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const start = isToday ? Math.max(0, nowMinutes - 5 * 60) : pattern.start;
    const created = toIso(day, start);
    const role = isToday ? "server" : pattern.role;
    const tipOuts: TipOut[] = role === "server"
      ? [
          { role: "bartender", amountCents: 2000 },
          { role: "host", amountCents: 1000 },
        ]
      : [];
    const shift: Shift = {
      id: createId(),
      date: day,
      startMinutes: start,
      endMinutes: isToday ? null : pattern.end,
      role,
      venue: isToday ? "The Copper Tap" : pattern.venue,
      notes: "",
      tipOuts,
      ...stamp(created),
    };
    shifts.push(shift);
    const checks = isToday ? TODAY_CHECKS : pattern.checks;
    for (const check of checks) {
      const entry = makeEntry(shift, check, now);
      if (entry) entries.push(entry);
    }
    day = addDays(day, 1);
    index += 1;
  }

  const opening = shifts[0];
  const days: ServiceDay[] = opening
    ? [
        {
          id: createId(),
          date: opening.date,
          pooled: true,
          pooledShareCents: 18000,
          createdAt: opening.createdAt,
          updatedAt: opening.updatedAt,
        },
      ]
    : [];

  return { shifts, entries, days };
}

import { describe, expect, it } from "vitest";

import { activeShift, percentDelta, shiftHours, summarize, summarizeRange, summarizeShift } from "@/data/calculations";
import { dayRange, startOfWeek } from "@/data/dates";
import type { Shift, TipEntryListItem } from "@/data/types";

function entry(partial: Partial<TipEntryListItem> & Pick<TipEntryListItem, "occurredAt" | "salesCents" | "cashTipCents" | "cardTipCents">): TipEntryListItem {
  return {
    id: partial.id ?? "entry",
    shiftId: partial.shiftId ?? null,
    notes: partial.notes ?? "",
    ocrText: null,
    hasReceipt: false,
    createdAt: partial.occurredAt,
    updatedAt: partial.occurredAt,
    ...partial,
  };
}

function shift(partial: Partial<Shift> & Pick<Shift, "date" | "startMinutes" | "endMinutes">): Shift {
  return {
    id: partial.id ?? "shift",
    role: partial.role ?? "server",
    venue: partial.venue ?? "The Copper Tap",
    notes: "",
    tipOuts: partial.tipOuts ?? [],
    createdAt: partial.date,
    updatedAt: partial.date,
    ...partial,
  };
}

describe("summaries", () => {
  it("computes tip percent from the totals, not an average of percents", () => {
    const summary = summarize(
      [
        entry({ occurredAt: "2026-12-03T18:00:00.000Z", salesCents: 1000, cashTipCents: 0, cardTipCents: 100 }),
        entry({ occurredAt: "2026-12-03T19:00:00.000Z", salesCents: 1000, cashTipCents: 0, cardTipCents: 300 }),
      ],
      null,
    );
    expect(summary.tipCents).toBe(400);
    expect(summary.salesCents).toBe(2000);
    expect(summary.tipRate).toBeCloseTo(0.2);
    expect(summary.hourlyCents).toBeNull();
  });

  it("keeps a stiffed check in the sales and shows a zero tip rate only when every tip is zero", () => {
    const summary = summarize([entry({ occurredAt: "2026-12-03T18:00:00.000Z", salesCents: 6400, cashTipCents: 0, cardTipCents: 0 })], 4);
    expect(summary.tipRate).toBe(0);
    expect(summary.hourlyCents).toBe(0);
    expect(summary.salesCents).toBe(6400);
  });

  it("counts an overnight shift across midnight", () => {
    const bar = shift({ id: "bar", date: "2026-12-01", startMinutes: 18 * 60, endMinutes: 24 * 60 + 30, role: "bartender" });
    expect(shiftHours(bar, new Date("2026-12-02T12:00:00"))).toBeCloseTo(6.5);
  });

  it("uses now as the end of an open shift", () => {
    const open = shift({ date: "2026-12-03", startMinutes: 16 * 60, endMinutes: null });
    const now = new Date(2026, 11, 3, 21, 0, 0);
    expect(shiftHours(open, now)).toBeCloseTo(5);
  });

  it("attributes tips to the shift they were attached to", () => {
    const dinner = shift({ id: "dinner", date: "2026-12-03", startMinutes: 16 * 60, endMinutes: 22 * 60 });
    const entries = [
      entry({ id: "a", shiftId: "dinner", occurredAt: "2026-12-03T22:00:00.000Z", salesCents: 5000, cashTipCents: 0, cardTipCents: 1000 }),
      entry({ id: "b", shiftId: "other", occurredAt: "2026-12-03T22:30:00.000Z", salesCents: 9000, cashTipCents: 0, cardTipCents: 2000 }),
    ];
    const summary = summarizeShift(entries, dinner, new Date(2026, 11, 3, 23, 0));
    expect(summary.tipCents).toBe(1000);
    expect(summary.salesCents).toBe(5000);
    expect(summary.hours).toBeCloseTo(6);
    expect(summary.hourlyCents).toBe(Math.round(1000 / 6));
  });

  it("limits a day summary to that local day", () => {
    const now = new Date(2026, 11, 3, 15, 0);
    const entries = [
      entry({ occurredAt: new Date(2026, 11, 3, 12, 0).toISOString(), salesCents: 1000, cashTipCents: 200, cardTipCents: 0 }),
      entry({ occurredAt: new Date(2026, 11, 2, 21, 0).toISOString(), salesCents: 8000, cashTipCents: 0, cardTipCents: 1600 }),
    ];
    const summary = summarizeRange(entries, [], dayRange("2026-12-03"), now);
    expect(summary.tipCents).toBe(200);
    expect(summary.checkCount).toBe(1);
  });

  it("starts the week on Sunday and can run Monday through Sunday", () => {
    expect(startOfWeek("2026-12-03")).toBe("2026-11-29");
    expect(startOfWeek("2026-11-29")).toBe("2026-11-29");
    expect(startOfWeek("2026-12-05")).toBe("2026-11-29");
    expect(startOfWeek("2026-12-03", 1)).toBe("2026-11-30");
  });

  it("subtracts tip-out from the shift and from the day", () => {
    const dinner = shift({
      id: "dinner",
      date: "2026-12-03",
      startMinutes: 16 * 60,
      endMinutes: 22 * 60,
      tipOuts: [
        { role: "bartender", amountCents: 2000 },
        { role: "host", amountCents: 1000 },
      ],
    });
    const entries = [
      entry({ id: "a", shiftId: "dinner", occurredAt: new Date(2026, 11, 3, 18, 0).toISOString(), salesCents: 10000, cashTipCents: 0, cardTipCents: 8000 }),
    ];
    const now = new Date(2026, 11, 3, 23, 0);
    const onShift = summarizeShift(entries, dinner, now);
    expect(onShift.grossTipCents).toBe(8000);
    expect(onShift.tipOutCents).toBe(3000);
    expect(onShift.tipCents).toBe(5000);
    expect(onShift.tipRate).toBeCloseTo(0.8);
    expect(onShift.hourlyCents).toBe(Math.round(5000 / 6));

    const day = summarizeRange(entries, [dinner], dayRange("2026-12-03"), now);
    expect(day.tipCents).toBe(5000);
    expect(day.grossTipCents).toBe(8000);
    expect(day.tipOutCents).toBe(3000);
  });

  it("uses the pooled share for a day and still subtracts tip-out", () => {
    const dinner = shift({
      id: "dinner",
      date: "2026-12-03",
      startMinutes: 16 * 60,
      endMinutes: 22 * 60,
      tipOuts: [{ role: "bartender", amountCents: 1500 }],
    });
    const entries = [
      entry({ shiftId: "dinner", occurredAt: new Date(2026, 11, 3, 18, 0).toISOString(), salesCents: 20000, cashTipCents: 0, cardTipCents: 4000 }),
    ];
    const now = new Date(2026, 11, 3, 23, 0);
    const day = summarizeRange(entries, [dinner], dayRange("2026-12-03"), now, [
      {
        id: "day",
        date: "2026-12-03",
        pooled: true,
        pooledShareCents: 5000,
        createdAt: "2026-12-03T12:00:00.000Z",
        updatedAt: "2026-12-03T12:00:00.000Z",
      },
    ]);
    expect(day.pooledDayCount).toBe(1);
    expect(day.pooledShareCents).toBe(5000);
    expect(day.grossTipCents).toBe(5000);
    expect(day.tipOutCents).toBe(1500);
    expect(day.tipCents).toBe(3500);
    expect(day.salesCents).toBe(20000);
    expect(day.checkCount).toBe(1);
    expect(day.tipRate).toBeCloseTo(5000 / 20000);
  });

  it("hides a comparison when the previous period was empty", () => {
    expect(percentDelta(100, 0)).toBeNull();
    expect(percentDelta(150, 100)).toBeCloseTo(0.5);
  });

  it("prefers today's open shift", () => {
    const older = shift({ id: "old", date: "2026-12-02", startMinutes: 16 * 60, endMinutes: null });
    const today = shift({ id: "today", date: "2026-12-03", startMinutes: 11 * 60, endMinutes: null });
    const found = activeShift([older, today], new Date(2026, 11, 3, 14, 0));
    expect(found?.id).toBe("today");
  });
});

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

  it("starts the week on Monday", () => {
    expect(startOfWeek("2026-12-03")).toBe("2026-11-30");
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

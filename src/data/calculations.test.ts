import { describe, expect, it } from "vitest";

import { activeShift, percentDelta, shiftHours, summarize, summarizeRange, summarizeShift } from "@/data/calculations";
import { dayRange, startOfWeek } from "@/data/dates";
import { settleTipOut } from "@/data/tipOuts";
import { tipAmountsFromReview } from "@/ocr/parseShiftReview";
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

  it("starts the week on Sunday and can start on Monday", () => {
    expect(startOfWeek("2026-12-03")).toBe("2026-11-29");
    expect(startOfWeek("2026-12-06")).toBe("2026-12-06");
    expect(startOfWeek("2026-12-03", 1)).toBe("2026-11-30");
  });

  it("subtracts category tip-outs from take-home and keeps the gross tip rate", () => {
    const host = settleTipOut(
      {
        role: "host",
        label: "Host",
        kind: "percent",
        percentBps: 200,
        categories: ["Appetizers", "Entree", "Salads", "Sandwiches"],
        basisCents: 0,
        amountCents: 0,
        sortOrder: 0,
      },
      [
        { category: "Appetizers", salesCents: 10900 },
        { category: "Entree", salesCents: 41000 },
        { category: "Salads", salesCents: 8900 },
        { category: "Sandwiches", salesCents: 12800 },
      ],
    );
    const bar = settleTipOut(
      {
        role: "bartender",
        label: "Bar",
        kind: "percent",
        percentBps: 300,
        categories: ["Beer", "Liquor", "Wine"],
        basisCents: 0,
        amountCents: 0,
        sortOrder: 1,
      },
      [
        { category: "Beer", salesCents: 1600 },
        { category: "Liquor", salesCents: 9400 },
        { category: "Wine", salesCents: 20900 },
      ],
    );
    expect(host.amountCents).toBe(1472);
    expect(host.basisCents).toBe(73600);
    expect(bar.amountCents).toBe(957);
    expect(bar.basisCents).toBe(31900);

    const dinner = shift({
      id: "dinner",
      date: "2026-11-12",
      startMinutes: 16 * 60 + 9,
      endMinutes: 21 * 60 + 33,
      netSalesCents: 114100,
      tipOuts: [
        { id: "host", ...host, label: "Host", categories: host.categories },
        { id: "bar", ...bar, label: "Bar", categories: bar.categories },
      ],
    });
    const summary = summarizeShift(
      [entry({ shiftId: "dinner", occurredAt: "2026-11-12T21:00:00.000Z", salesCents: 114100, cashTipCents: 0, cardTipCents: 19790 })],
      dinner,
      new Date(2026, 10, 12, 22, 0),
    );
    expect(summary.grossTipCents).toBe(19790);
    expect(summary.tipOutCents).toBe(2429);
    expect(summary.tipCents).toBe(19790 - 2429);
    expect(summary.salesCents).toBe(114100);
    expect(summary.tipRate).toBeCloseTo(19790 / 114100);
    expect(summary.takeHome).toBe("net");
  });

  it("uses a pooled day's share in the day total and still reports gross and tip-out", () => {
    const now = new Date(2026, 10, 12, 22, 0);
    const dinner = shift({
      id: "dinner",
      date: "2026-11-12",
      startMinutes: 16 * 60,
      endMinutes: 22 * 60,
      tipOuts: [
        {
          id: "host",
          role: "host",
          label: "Host",
          kind: "flat",
          percentBps: 0,
          categories: [],
          basisCents: 0,
          amountCents: 2429,
          sortOrder: 0,
        },
      ],
    });
    const entries = [entry({ shiftId: "dinner", occurredAt: new Date(2026, 10, 12, 21, 0).toISOString(), salesCents: 114100, cashTipCents: 0, cardTipCents: 19790 })];
    const summary = summarizeRange(entries, [dinner], dayRange("2026-11-12"), now, [
      {
        id: "day:2026-11-12",
        date: "2026-11-12",
        pooled: false,
        shareCents: 0,
        createdAt: "2026-11-12T00:00:00.000Z",
        updatedAt: "2026-11-12T00:00:00.000Z",
      },
    ]);
    expect(summary.tipCents).toBe(19790 - 2429);

    const pooled = summarizeRange(entries, [dinner], dayRange("2026-11-12"), now, [
      {
        id: "day:2026-11-12",
        date: "2026-11-12",
        pooled: true,
        shareCents: 15000,
        createdAt: "2026-11-12T00:00:00.000Z",
        updatedAt: "2026-11-12T00:00:00.000Z",
      },
    ]);
    expect(pooled.tipCents).toBe(15000);
    expect(pooled.grossTipCents).toBe(19790);
    expect(pooled.tipOutCents).toBe(2429);
    expect(pooled.takeHome).toBe("share");
    expect(pooled.salesCents).toBe(114100);
  });

  it("keeps a receipt tip-out when category sales are incomplete and ignores shifts outside a custom range", () => {
    const kept = settleTipOut(
      {
        role: "host",
        label: "Host",
        kind: "percent",
        percentBps: 200,
        categories: ["Appetizers", "Entree", "Salads", "Sandwiches"],
        basisCents: 73600,
        amountCents: 1472,
        sortOrder: 0,
      },
      [{ category: "Entree", salesCents: 41000 }],
    );
    expect(kept.amountCents).toBe(1472);

    const morning = shift({
      id: "am",
      date: "2026-12-03",
      startMinutes: 9 * 60,
      endMinutes: 11 * 60,
      tipOuts: [{ id: "am-out", role: "host", label: "Host", kind: "flat", percentBps: 0, categories: [], basisCents: 0, amountCents: 500, sortOrder: 0 }],
    });

    const evening = shift({
      id: "pm",
      date: "2026-12-03",
      startMinutes: 16 * 60,
      endMinutes: 22 * 60,
      tipOuts: [{ id: "pm-out", role: "bartender", label: "Bar", kind: "flat", percentBps: 0, categories: [], basisCents: 0, amountCents: 700, sortOrder: 0 }],
    });
    const now = new Date(2026, 11, 3, 21, 0);
    const summary = summarizeRange(
      [
        entry({ shiftId: "am", occurredAt: new Date(2026, 11, 3, 10, 0).toISOString(), salesCents: 1000, cashTipCents: 0, cardTipCents: 1000 }),
        entry({ shiftId: "pm", occurredAt: new Date(2026, 11, 3, 18, 0).toISOString(), salesCents: 2000, cashTipCents: 0, cardTipCents: 2000 }),
      ],
      [morning, evening],
      { start: new Date(2026, 11, 3, 15, 0), end: new Date(2026, 11, 3, 20, 0) },
      now,
    );
    expect(summary.grossTipCents).toBe(2000);
    expect(summary.tipOutCents).toBe(700);
    expect(summary.tipCents).toBe(1300);
    expect(tipAmountsFromReview({ date: null, startMinutes: null, endMinutes: null, employeeName: null, venue: null, cashTipCents: 1000, cardTipCents: null, totalTipCents: 5000, netSalesCents: null, grossSalesCents: null, cashCollectedCents: null, owedCents: null, categories: [], tipOuts: [], tipOutTotalCents: null }).cardTipCents).toBe(4000);
  });

  it("keeps a reported tip-out without category sales or a usable basis", () => {
    const line = {
      role: "host" as const,
      label: "Host",
      kind: "percent" as const,
      percentBps: 0,
      categories: ["Entree"],
      basisCents: 0,
      amountCents: 1472,
      sortOrder: 0,
    };
    expect(settleTipOut(line, []).amountCents).toBe(1472);
    expect(settleTipOut({ ...line, percentBps: 200 }, []).amountCents).toBe(1472);
    expect(settleTipOut({ ...line, percentBps: 200, basisCents: 41000 }, []).amountCents).toBe(820);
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

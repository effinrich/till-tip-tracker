import { describe, expect, it } from "vitest";

import { createMemoryBook } from "@/data/localRepository";
import type { NewShift, Shift } from "@/data/types";

const input: NewShift = {
  date: "2026-12-03",
  startMinutes: 960,
  endMinutes: 1380,
  role: "bartender",
  venue: "Halden Room",
  notes: "",
};

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

function legacyShift(): Shift {
  return {
    id: "legacy-shift",
    date: "2026-12-01",
    startMinutes: 600,
    endMinutes: 900,
    role: "server",
    venue: "The Copper Tap",
    notes: "",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

describe("memory book", () => {
  it("keeps two accounts on one device apart", async () => {
    const book = createMemoryBook(storage());
    const ada = book.repoFor("user_ada");
    const ben = book.repoFor("user_ben");
    await ada.createShift(input);
    expect(await ada.listShifts()).toHaveLength(1);
    expect(await ben.listShifts()).toEqual([]);
    await ben.clearAll();
    expect(await ada.listShifts()).toHaveLength(1);
  });

  it("claims pre-account rows for the first signed-in user", async () => {
    const disk = storage();
    disk.setItem("till.v1", JSON.stringify({ shifts: [legacyShift()], entries: [] }));
    const book = createMemoryBook(disk);
    const claimed = await book.adoptLegacy("user_ada");
    expect(claimed.shifts.map((shift) => shift.id)).toEqual(["legacy-shift"]);
    expect(await book.repoFor("user_ada").listShifts()).toHaveLength(1);
    expect(await book.repoFor("user_ben").listShifts()).toEqual([]);
    expect(await book.adoptLegacy("user_ben")).toEqual({ shifts: [], entries: [] });
  });

  it("keeps a shift's tip-out, category sales, rules, and a pooled day, and still reads an old book", async () => {
    const disk = storage();
    disk.setItem("till.v1", JSON.stringify({ shifts: [legacyShift()], entries: [] }));
    const book = createMemoryBook(disk);
    const ada = book.repoFor("user_ada");
    await book.adoptLegacy("user_ada");
    expect((await ada.listShifts())[0]?.tipOuts).toEqual([]);
    expect(await ada.getPreferences()).toEqual({ weekStartsOn: 0, rulesConfigured: false, updatedAt: "" });

    const saved = await ada.saveTipOutRules([
      { role: "host", label: "Host", kind: "percent", percentBps: 200, categories: ["Appetizers", "Entree"], flatCents: 0, sortOrder: 0 },
    ]);
    const shift = await ada.createShift({
      ...input,
      netSalesCents: 114100,
      categorySales: [{ category: "Appetizers", salesCents: 10900 }],
      tipOuts: [{ role: "host", label: "Host", kind: "percent", percentBps: 200, categories: ["Appetizers"], basisCents: 0, amountCents: 0, sortOrder: 0 }],
    });
    expect(shift.tipOuts?.[0]?.amountCents).toBe(218);
    expect(shift.netSalesCents).toBe(114100);
    await ada.saveDayPool({ date: "2026-12-03", pooled: true, shareCents: 5000 });
    await ada.savePreferences({ weekStartsOn: 0 });

    const reloaded = createMemoryBook(disk).repoFor("user_ada");
    expect((await reloaded.listShifts())[0]?.categorySales?.[0]?.category).toBe("Appetizers");
    expect((await reloaded.listTipOutRules()).map((rule) => rule.id)).toEqual(saved.map((rule) => rule.id));
    expect(await reloaded.listDayPools()).toMatchObject([{ date: "2026-12-03", pooled: true, shareCents: 5000 }]);
    expect((await reloaded.getPreferences()).weekStartsOn).toBe(0);
    expect((await reloaded.getPreferences()).rulesConfigured).toBe(true);
  });

  it("does not keep a shift when the review check is invalid", async () => {
    const book = createMemoryBook(storage());
    const ada = book.repoFor("user_ada");
    await expect(
      ada.createShiftWithEntry(input, {
        occurredAt: "2026-12-03T20:00:00.000Z",
        salesCents: 0,
        cashTipCents: 0,
        cardTipCents: 0,
        notes: "",
        ocrText: null,
        receiptBase64: null,
      }),
    ).rejects.toThrow(/sale or a tip/);
    expect(await ada.listShifts()).toEqual([]);
  });
});

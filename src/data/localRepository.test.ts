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
  tipOuts: [{ role: "host", amountCents: 500 }],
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
    tipOuts: [],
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
    expect(await book.adoptLegacy("user_ben")).toEqual({ shifts: [], entries: [], days: [] });
  });

  it("keeps tip-outs and a pooled day, and reads a shift saved before tip-outs", async () => {
    const disk = storage();
    disk.setItem(
      "till.v1",
      JSON.stringify({
        shifts: [
          {
            id: "old",
            date: "2026-12-02",
            startMinutes: 600,
            endMinutes: 900,
            role: "server",
            venue: "The Copper Tap",
            notes: "",
            createdAt: "2026-12-02T10:00:00.000Z",
            updatedAt: "2026-12-02T10:00:00.000Z",
            userId: "user_ada",
          },
        ],
        entries: [],
      }),
    );
    const book = createMemoryBook(disk);
    const ada = book.repoFor("user_ada");
    expect((await ada.listShifts())[0]?.tipOuts).toEqual([]);
    await ada.updateShift("old", { ...input, date: "2026-12-02", tipOuts: [{ role: "bartender", amountCents: 1200 }] });
    expect((await ada.listShifts())[0]?.tipOuts).toEqual([{ role: "bartender", amountCents: 1200 }]);
    const day = await ada.saveDay({ date: "2026-12-02", pooled: true, pooledShareCents: 4500 });
    expect(day.pooled).toBe(true);
    expect(await ada.listDays()).toEqual([day]);
    expect(await book.getWeekStartsOn("user_ada")).toBe(0);
    await book.setWeekStartsOn("user_ada", 1);
    expect(await book.getWeekStartsOn("user_ada")).toBe(1);
    expect(await book.getWeekStartsOn("user_ben")).toBe(0);
  });
});

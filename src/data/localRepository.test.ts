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
});

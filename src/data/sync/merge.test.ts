import { describe, expect, it } from "vitest";

import { isNewer, mergeBooks } from "@/data/sync/merge";
import type { Shift, TipEntry } from "@/data/types";

function shift(id: string, updatedAt: string, extra: Partial<Shift> = {}): Shift {
  return {
    id,
    date: "2026-12-03",
    startMinutes: 16 * 60,
    endMinutes: 23 * 60,
    role: "server",
    venue: "The Copper Tap",
    notes: "",
    tipOuts: [],
    createdAt: updatedAt,
    updatedAt,
    ...extra,
  };
}

function entry(id: string, updatedAt: string, extra: Partial<TipEntry> = {}): TipEntry {
  return {
    id,
    shiftId: "shift-1",
    occurredAt: updatedAt,
    salesCents: 3900,
    cashTipCents: 0,
    cardTipCents: 800,
    notes: "",
    ocrText: null,
    receiptBase64: null,
    createdAt: updatedAt,
    updatedAt,
    ...extra,
  };
}

const emptyOptions = {
  dropLocalOnly: true,
  keepShiftIds: [],
  keepEntryIds: [],
  keepDayDates: [],
  deletedShiftIds: [],
  deletedEntryIds: [],
  deletedDayDates: [],
  pendingShiftIds: [],
  pendingEntryIds: [],
  pendingDayDates: [],
};

describe("mergeBooks", () => {
  it("keeps the copy with the later updatedAt", () => {
    const merged = mergeBooks(
      { shifts: [shift("a", "2026-12-03T20:00:00.000Z", { venue: "Local" })], entries: [], days: [] },
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z", { venue: "Remote" })], entries: [], days: [] },
      emptyOptions,
    );
    expect(merged.shifts[0]?.venue).toBe("Local");
  });

  it("lets a pending local edit win even when the remote timestamp is newer", () => {
    const merged = mergeBooks(
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z", { notes: "edited here" })], entries: [], days: [] },
      { shifts: [shift("a", "2026-12-03T21:00:00.000Z", { notes: "other phone" })], entries: [], days: [] },
      { ...emptyOptions, pendingShiftIds: ["a"] },
    );
    expect(merged.shifts[0]?.notes).toBe("edited here");
  });

  it("drops a remote row that was deleted locally and has not been pushed", () => {
    const merged = mergeBooks(
      { shifts: [], entries: [], days: [] },
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z")], entries: [], days: [] },
      { ...emptyOptions, deletedShiftIds: ["a"] },
    );
    expect(merged.shifts).toEqual([]);
  });

  it("keeps local-only rows while the upload decision is still open", () => {
    const merged = mergeBooks(
      { shifts: [shift("local", "2026-12-03T18:00:00.000Z")], entries: [], days: [] },
      { shifts: [shift("remote", "2026-12-03T18:00:00.000Z")], entries: [], days: [] },
      { ...emptyOptions, dropLocalOnly: false },
    );
    expect(merged.shifts.map((item) => item.id).sort()).toEqual(["local", "remote"]);
  });

  it("drops local-only rows after sync is established, except held ones", () => {
    const merged = mergeBooks(
      { shifts: [shift("kept", "2026-12-03T18:00:00.000Z"), shift("gone", "2026-12-03T18:00:00.000Z")], entries: [], days: [] },
      { shifts: [], entries: [], days: [] },
      { ...emptyOptions, keepShiftIds: ["kept"] },
    );
    expect(merged.shifts.map((item) => item.id)).toEqual(["kept"]);
  });

  it("clears a shift link when the shift itself is gone", () => {
    const merged = mergeBooks(
      { shifts: [], entries: [entry("check", "2026-12-03T18:00:00.000Z", { shiftId: "missing" })], days: [] },
      { shifts: [], entries: [], days: [] },
      { ...emptyOptions, dropLocalOnly: false },
    );
    expect(merged.entries[0]?.shiftId).toBeNull();
  });

  it("merges pooled days by date and keeps a pending local share", () => {
    const day = {
      id: "user:2026-12-03",
      date: "2026-12-03",
      pooled: true,
      pooledShareCents: 4000,
      createdAt: "2026-12-03T12:00:00.000Z",
      updatedAt: "2026-12-03T12:00:00.000Z",
    };
    const merged = mergeBooks(
      { shifts: [], entries: [], days: [{ ...day, pooledShareCents: 4500 }] },
      { shifts: [], entries: [], days: [{ ...day, pooledShareCents: 4000, updatedAt: "2026-12-03T18:00:00.000Z" }] },
      { ...emptyOptions, pendingDayDates: ["2026-12-03"] },
    );
    expect(merged.days[0]?.pooledShareCents).toBe(4500);
  });

  it("compares timestamps by instant, not string format", () => {
    expect(isNewer("2026-12-03T18:00:00.000Z", "2026-12-03T18:00:00+00:00")).toBe(false);
    expect(isNewer("2026-12-03T18:00:01.000Z", "2026-12-03T18:00:00+00:00")).toBe(true);
  });
});

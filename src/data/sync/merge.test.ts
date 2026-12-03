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
  deletedShiftIds: [],
  deletedEntryIds: [],
  pendingShiftIds: [],
  pendingEntryIds: [],
};

describe("mergeBooks", () => {
  it("keeps the copy with the later updatedAt", () => {
    const merged = mergeBooks(
      { shifts: [shift("a", "2026-12-03T20:00:00.000Z", { venue: "Local" })], entries: [] },
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z", { venue: "Remote" })], entries: [] },
      emptyOptions,
    );
    expect(merged.shifts[0]?.venue).toBe("Local");
  });

  it("lets a pending local edit win even when the remote timestamp is newer", () => {
    const merged = mergeBooks(
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z", { notes: "edited here" })], entries: [] },
      { shifts: [shift("a", "2026-12-03T21:00:00.000Z", { notes: "other phone" })], entries: [] },
      { ...emptyOptions, pendingShiftIds: ["a"] },
    );
    expect(merged.shifts[0]?.notes).toBe("edited here");
  });

  it("drops a remote row that was deleted locally and has not been pushed", () => {
    const merged = mergeBooks(
      { shifts: [], entries: [] },
      { shifts: [shift("a", "2026-12-03T18:00:00.000Z")], entries: [] },
      { ...emptyOptions, deletedShiftIds: ["a"] },
    );
    expect(merged.shifts).toEqual([]);
  });

  it("keeps local-only rows while the upload decision is still open", () => {
    const merged = mergeBooks(
      { shifts: [shift("local", "2026-12-03T18:00:00.000Z")], entries: [] },
      { shifts: [shift("remote", "2026-12-03T18:00:00.000Z")], entries: [] },
      { ...emptyOptions, dropLocalOnly: false },
    );
    expect(merged.shifts.map((item) => item.id).sort()).toEqual(["local", "remote"]);
  });

  it("drops local-only rows after sync is established, except held ones", () => {
    const merged = mergeBooks(
      { shifts: [shift("kept", "2026-12-03T18:00:00.000Z"), shift("gone", "2026-12-03T18:00:00.000Z")], entries: [] },
      { shifts: [], entries: [] },
      { ...emptyOptions, keepShiftIds: ["kept"] },
    );
    expect(merged.shifts.map((item) => item.id)).toEqual(["kept"]);
  });

  it("clears a shift link when the shift itself is gone", () => {
    const merged = mergeBooks(
      { shifts: [], entries: [entry("check", "2026-12-03T18:00:00.000Z", { shiftId: "missing" })] },
      { shifts: [], entries: [] },
      { ...emptyOptions, dropLocalOnly: false },
    );
    expect(merged.entries[0]?.shiftId).toBeNull();
  });

  it("compares timestamps by instant, not string format", () => {
    expect(isNewer("2026-12-03T18:00:00.000Z", "2026-12-03T18:00:00+00:00")).toBe(false);
    expect(isNewer("2026-12-03T18:00:01.000Z", "2026-12-03T18:00:00+00:00")).toBe(true);
  });
});

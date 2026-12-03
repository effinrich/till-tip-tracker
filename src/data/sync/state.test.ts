import { describe, expect, it } from "vitest";

import { freshSyncState, parseSyncState } from "@/data/sync/state";

describe("parseSyncState", () => {
  it("drops a corrupt payload back to a fresh pending sync", () => {
    expect(parseSyncState("{", "user_a")).toEqual(freshSyncState("user_a"));
  });

  it("keeps a valid outbox and ignores unknown operations", () => {
    const raw = JSON.stringify({
      uploadDecision: "declined",
      heldShiftIds: ["s"],
      outbox: [{ kind: "upsert-entry", entryId: "e" }, { kind: "nope" }],
      lastSyncedAt: "2026-12-03T18:00:00.000Z",
    });
    const state = parseSyncState(raw, "user_a");
    expect(state.uploadDecision).toBe("declined");
    expect(state.heldShiftIds).toEqual(["s"]);
    expect(state.outbox).toEqual([{ kind: "upsert-entry", entryId: "e" }]);
    expect(state.userId).toBe("user_a");
  });
});

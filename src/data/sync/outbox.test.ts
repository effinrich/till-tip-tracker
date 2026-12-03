import { describe, expect, it } from "vitest";

import { enqueue } from "@/data/sync/outbox";

describe("enqueue", () => {
  it("keeps only the latest change for a row", () => {
    const first = enqueue([], { kind: "upsert-shift", shiftId: "a" });
    const second = enqueue(first, { kind: "upsert-shift", shiftId: "a" });
    const third = enqueue(second, { kind: "delete-shift", shiftId: "a" });
    expect(third).toEqual([{ kind: "delete-shift", shiftId: "a" }]);
  });

  it("turns edits after a clear into a full replace", () => {
    const cleared = enqueue([{ kind: "upsert-entry", entryId: "e" }], { kind: "clear-all" });
    expect(cleared).toEqual([{ kind: "clear-all" }]);
    expect(enqueue(cleared, { kind: "upsert-shift", shiftId: "s" })).toEqual([{ kind: "replace-all" }]);
  });
});

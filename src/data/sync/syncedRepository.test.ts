import { describe, expect, it } from "vitest";

import { createMemoryBook } from "@/data/localRepository";
import type { CloudBook } from "@/data/sync/cloud";
import { createSyncedRepository } from "@/data/sync/syncedRepository";
import { createMemorySyncStore } from "@/data/sync/state";
import type { DayPool, NewShift, NewTipEntry, Preferences, Shift, TillSnapshot, TipEntry, TipOutRule } from "@/data/types";

const shiftInput: NewShift = {
  date: "2026-12-03",
  startMinutes: 16 * 60,
  endMinutes: 23 * 60,
  role: "server",
  venue: "The Copper Tap",
  notes: "",
};

const entryInput: NewTipEntry = {
  shiftId: null,
  occurredAt: "2026-12-03T20:00:00.000Z",
  salesCents: 3900,
  cashTipCents: 0,
  cardTipCents: 800,
  notes: "Table 14",
  ocrText: null,
  receiptBase64: "aGVsbG8=",
};

function emptyCloud(initial: TillSnapshot = { shifts: [], entries: [] }): TillSnapshot {
  return {
    shifts: initial.shifts.map((shift) => ({ ...shift })),
    entries: initial.entries.map((entry) => ({ ...entry })),
    tipOutRules: [...(initial.tipOutRules ?? [])],
    dayPools: [...(initial.dayPools ?? [])],
    preferences: initial.preferences ?? null,
  };
}

function memoryCloud(initial: TillSnapshot = { shifts: [], entries: [] }): CloudBook & {
  failNext(times?: number): void;
  set(snapshot: TillSnapshot): void;
  snapshot(): TillSnapshot;
} {
  let book = emptyCloud(initial);
  let failures = 0;
  const boom = () => {
    if (failures > 0) {
      failures -= 1;
      throw new Error("offline");
    }
  };
  return {
    failNext(times = 1) {
      failures = times;
    },
    set(snapshot: TillSnapshot) {
      book = emptyCloud(snapshot);
    },
    snapshot() {
      return emptyCloud(book);
    },
    async fetchAll() {
      boom();
      return this.snapshot();
    },
    async upsertShift(shift: Shift) {
      boom();
      book.shifts = [...(book.shifts ?? []).filter((item) => item.id !== shift.id), { ...shift }];
    },
    async deleteShift(id: string) {
      boom();
      book.shifts = (book.shifts ?? []).filter((item) => item.id !== id);
      book.entries = (book.entries ?? []).map((entry) => (entry.shiftId === id ? { ...entry, shiftId: null } : entry));
    },
    async upsertEntry(entry: TipEntry) {
      boom();
      if (entry.shiftId && !(book.shifts ?? []).some((item) => item.id === entry.shiftId)) throw new Error("shift missing");
      book.entries = [...(book.entries ?? []).filter((item) => item.id !== entry.id), { ...entry }];
    },
    async deleteEntry(id: string) {
      boom();
      book.entries = (book.entries ?? []).filter((item) => item.id !== id);
    },
    async replaceAll(snapshot: TillSnapshot) {
      boom();
      book = emptyCloud(snapshot);
    },
    async clearAll() {
      boom();
      book = emptyCloud();
    },
    async replaceRules(rules: TipOutRule[]) {
      boom();
      book.tipOutRules = rules.map((rule) => ({ ...rule }));
    },
    async upsertDayPool(pool: DayPool) {
      boom();
      book.dayPools = [...(book.dayPools ?? []).filter((item) => item.id !== pool.id && item.date !== pool.date), { ...pool }];
    },
    async upsertPreferences(preferences: Preferences) {
      boom();
      book.preferences = { ...preferences };
    },
  };
}

function bookFor(userId = "user_a") {
  const store = createMemoryBook(null);
  const local = store.repoFor(userId);
  const cloud = memoryCloud();
  const sync = createMemorySyncStore(null);
  const repo = createSyncedRepository(local, cloud, sync, userId);
  return { local, cloud, repo };
}

describe("synced repository", () => {
  it("reads local data while the network is down and uploads it on the next flush", async () => {
    const { cloud, repo } = bookFor();
    cloud.failNext(5);
    await repo.start();
    const shift = await repo.createShift(shiftInput);
    expect(await repo.listShifts()).toEqual([shift]);
    expect(cloud.snapshot().shifts).toEqual([]);
    expect(repo.status().pending).toBe(1);
    expect(repo.status().lastError).toBe("offline");

    cloud.failNext(0);
    await repo.flush();
    expect(cloud.snapshot().shifts.map((item) => item.id)).toEqual([shift.id]);
    expect(repo.status().pending).toBe(0);
    expect(repo.status().lastError).toBeNull();
  });

  it("offers to upload an existing local book and waits for a yes", async () => {
    const { cloud, repo } = bookFor();
    await repo.createShift(shiftInput);
    await repo.start();
    expect(repo.status().offerUpload).toBe(true);
    expect(cloud.snapshot().shifts).toEqual([]);

    await repo.acceptUpload();
    expect(repo.status().offerUpload).toBe(false);
    expect(cloud.snapshot().shifts).toHaveLength(1);
  });

  it("keeps a declined book on the device and still syncs new checks", async () => {
    const { cloud, repo } = bookFor();
    const existing = await repo.createShift(shiftInput);
    await repo.start();
    await repo.declineUpload();
    expect(cloud.snapshot().shifts).toEqual([]);
    expect(repo.status().heldCount).toBe(1);

    const entry = await repo.createEntry({ ...entryInput, shiftId: null });
    await repo.flush();
    expect(cloud.snapshot().shifts).toEqual([]);
    expect(cloud.snapshot().entries.map((item) => item.id)).toEqual([entry.id]);
    expect(cloud.snapshot().entries[0]?.receiptBase64).toBe("aGVsbG8=");

    await repo.createEntry({ ...entryInput, shiftId: existing.id, notes: "On the held shift" });
    await repo.flush();
    expect(cloud.snapshot().shifts.map((item) => item.id)).toEqual([existing.id]);
  });

  it("uploads a held shift after it is edited", async () => {
    const { cloud, repo } = bookFor();
    const existing = await repo.createShift(shiftInput);
    await repo.start();
    await repo.declineUpload();
    await repo.updateShift(existing.id, { ...shiftInput, notes: "Section 4" });
    await repo.flush();
    expect(cloud.snapshot().shifts[0]?.notes).toBe("Section 4");
    expect(repo.status().heldCount).toBe(0);
  });

  it("does not delete a never-uploaded row from the cloud when it is removed locally", async () => {
    const { cloud, repo } = bookFor();
    const existing = await repo.createShift(shiftInput);
    await repo.start();
    await repo.declineUpload();
    await repo.deleteShift(existing.id);
    await repo.flush();
    expect(cloud.snapshot().shifts).toEqual([]);
    expect(await repo.listShifts()).toEqual([]);
  });

  it("pulls a newer remote row and removes rows deleted on another device", async () => {
    const { cloud, repo, local } = bookFor();
    await repo.start();
    const shift = await repo.createShift(shiftInput);
    await repo.flush();
    const remote = cloud.snapshot();
    cloud.set({
      shifts: [{ ...shift, venue: "Halden Room", updatedAt: "2099-01-01T00:00:00.000Z" }],
      entries: remote.entries,
    });
    await repo.flush();
    expect((await repo.listShifts())[0]?.venue).toBe("Halden Room");

    cloud.set({ shifts: [], entries: [] });
    await repo.flush();
    expect(await local.listShifts()).toEqual([]);
  });

  it("replaces and clears the cloud book", async () => {
    const { cloud, repo } = bookFor();
    await repo.start();
    await repo.createShift(shiftInput);
    await repo.flush();
    await repo.clearAll();
    await repo.flush();
    expect(cloud.snapshot()).toEqual({ shifts: [], entries: [], tipOutRules: [], dayPools: [], preferences: null });

    const replacement: TillSnapshot = {
      shifts: [
        {
          id: "demo-shift",
          date: shiftInput.date,
          startMinutes: shiftInput.startMinutes,
          endMinutes: shiftInput.endMinutes,
          role: shiftInput.role,
          venue: shiftInput.venue,
          notes: shiftInput.notes,
          createdAt: "2026-12-03T16:00:00.000Z",
          updatedAt: "2026-12-03T16:00:00.000Z",
        },
      ],
      entries: [],
    };
    await repo.replaceAll(replacement);
    await repo.flush();
    expect(cloud.snapshot().shifts.map((item) => item.id)).toEqual(["demo-shift"]);
  });

  it("uploads a queued replacement before adopting the remote book", async () => {
    const { cloud, repo } = bookFor();
    await repo.start();
    const shift = await repo.createShift(shiftInput);
    await repo.flush();
    await repo.replaceAll({
      shifts: [{ ...shift, id: "replacement", venue: "Replacement" }],
      entries: [],
    });
    cloud.set({ shifts: [{ ...shift, id: "remote-only", venue: "Remote" }], entries: [] });
    await repo.start();
    expect((await repo.listShifts()).map((item) => item.id)).toEqual(["replacement"]);
    expect(cloud.snapshot().shifts.map((item) => item.id)).toEqual(["replacement"]);
  });

  it("does not upload a pre-account edit before the offer is known", async () => {
    const { cloud, repo } = bookFor();
    const shift = await repo.createShift(shiftInput);
    cloud.failNext(1);
    await repo.start();
    expect(repo.status().offerUpload).toBe(false);
    await repo.updateShift(shift.id, { ...shiftInput, notes: "Still local" });
    await repo.flush();
    expect(repo.status().offerUpload).toBe(true);
    expect(cloud.snapshot().shifts).toEqual([]);
  });

  it("keeps a new check with an offered shift until the upload is accepted", async () => {
    const { cloud, repo } = bookFor();
    const shift = await repo.createShift(shiftInput);
    await repo.start();
    await repo.createEntry({ ...entryInput, shiftId: shift.id });
    await repo.flush();
    expect(cloud.snapshot().entries).toEqual([]);
    await repo.declineUpload();
    expect(cloud.snapshot().shifts).toEqual([]);
    expect(cloud.snapshot().entries).toEqual([]);
    expect(repo.status().heldCount).toBe(2);
  });

  it("pulls after a rejected check upload without dropping the queued change", async () => {
    const { cloud, repo } = bookFor();
    await repo.start();
    const shift = await repo.createShift(shiftInput);
    await repo.flush();
    cloud.set({ shifts: [], entries: [] });
    await repo.createEntry({ ...entryInput, shiftId: shift.id });
    await repo.flush();
    expect(await repo.listShifts()).toEqual([]);
    expect(cloud.snapshot().entries).toHaveLength(1);
    expect(cloud.snapshot().entries[0]?.shiftId).toBeNull();
  });

  it("saves a shift while a pull is stalled", async () => {
    const { cloud, repo } = bookFor();
    let release: (snapshot: TillSnapshot) => void = () => undefined;
    const original = cloud.fetchAll.bind(cloud);
    cloud.fetchAll = () => new Promise((resolve) => {
      release = resolve;
    });
    const syncing = repo.flush();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const saved = await Promise.race([
      repo.createShift(shiftInput).then(() => "saved"),
      new Promise((resolve) => setTimeout(() => resolve("blocked"), 50)),
    ]);
    expect(saved).toBe("saved");
    release(await original());
    await syncing;
  });

  it("retries a failed upload without dropping the outbox", async () => {
    const { cloud, repo } = bookFor();
    await repo.start();
    cloud.failNext(1);
    await repo.createEntry(entryInput);
    await repo.flush();
    expect(repo.status().pending).toBe(1);
    await repo.flush();
    expect(repo.status().pending).toBe(0);
    expect(cloud.snapshot().entries).toHaveLength(1);
  });
});

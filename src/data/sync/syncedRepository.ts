import type { TillRepository } from "@/data/repository";
import type { CloudBook } from "@/data/sync/cloud";
import { mergeBooks, type MergeOptions } from "@/data/sync/merge";
import { enqueue, type OutboxOp } from "@/data/sync/outbox";
import { readSnapshot, sameSnapshot } from "@/data/sync/snapshot";
import { freshSyncState, type SyncState, type SyncStore, type UploadDecision } from "@/data/sync/state";
import type { NewShift, NewTipEntry, Shift, TipEntry } from "@/data/types";

export type SyncSnapshot = {
  mode: "cloud";
  pending: number;
  heldCount: number;
  offerUpload: boolean;
  lastError: string | null;
  lastSyncedAt: string | null;
};

export type SyncedRepository = TillRepository & {
  start(): Promise<void>;
  flush(): Promise<void>;
  acceptUpload(): Promise<void>;
  declineUpload(): Promise<void>;
  uploadHeld(): Promise<void>;
  status(): SyncSnapshot;
};

type Options = {
  onStatus?: (status: SyncSnapshot) => void;
  onChange?: () => void;
};

export function createSyncedRepository(
  local: TillRepository,
  cloud: CloudBook,
  syncStore: SyncStore,
  userId: string,
  options: Options = {},
): SyncedRepository {
  let state = freshSyncState(userId);
  let lastError: string | null = null;
  let tail: Promise<void> = Promise.resolve();

  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function status(): SyncSnapshot {
    const offerShifts = state.offerShiftIds;
    const offerEntries = state.offerEntryIds;
    const offerUpload =
      state.uploadDecision === "pending" &&
      offerShifts !== null &&
      offerEntries !== null &&
      (offerShifts.length > 0 || offerEntries.length > 0);
    return {
      mode: "cloud",
      pending: state.outbox.length,
      heldCount: state.heldShiftIds.length + state.heldEntryIds.length,
      offerUpload,
      lastError,
      lastSyncedAt: state.lastSyncedAt,
    };
  }

  function emit(dataChanged: boolean) {
    options.onStatus?.(status());
    if (dataChanged) options.onChange?.();
  }

  async function saveState() {
    await syncStore.save(state);
  }

  function releaseHold(kind: "shift" | "entry", id: string) {
    if (kind === "shift") state.heldShiftIds = state.heldShiftIds.filter((item) => item !== id);
    else state.heldEntryIds = state.heldEntryIds.filter((item) => item !== id);
  }

  function dropOffer(kind: "shift" | "entry", id: string) {
    if (kind === "shift" && state.offerShiftIds) state.offerShiftIds = state.offerShiftIds.filter((item) => item !== id);
    if (kind === "entry" && state.offerEntryIds) state.offerEntryIds = state.offerEntryIds.filter((item) => item !== id);
    if (
      state.uploadDecision === "pending" &&
      state.offerShiftIds &&
      state.offerEntryIds &&
      state.offerShiftIds.length === 0 &&
      state.offerEntryIds.length === 0
    ) {
      state.uploadDecision = "empty";
    }
  }

  function mergeOptions(): MergeOptions {
    const pending = state.uploadDecision === "pending";
    return {
      dropLocalOnly: !pending,
      keepShiftIds: [...state.heldShiftIds, ...(pending ? (state.offerShiftIds ?? []) : [])],
      keepEntryIds: [...state.heldEntryIds, ...(pending ? (state.offerEntryIds ?? []) : [])],
      deletedShiftIds: idsOf(state.outbox, "delete-shift"),
      deletedEntryIds: idsOf(state.outbox, "delete-entry"),
      pendingShiftIds: idsOf(state.outbox, "upsert-shift"),
      pendingEntryIds: idsOf(state.outbox, "upsert-entry"),
    };
  }

  async function pull(): Promise<boolean> {
    const remote = await cloud.fetchAll();
    const localBook = await readSnapshot(local);
    if (state.uploadDecision === "pending" && state.offerShiftIds === null) {
      const remoteShiftIds = new Set(remote.shifts.map((shift) => shift.id));
      const remoteEntryIds = new Set(remote.entries.map((entry) => entry.id));
      state.offerShiftIds = localBook.shifts.filter((shift) => !remoteShiftIds.has(shift.id)).map((shift) => shift.id);
      state.offerEntryIds = localBook.entries.filter((entry) => !remoteEntryIds.has(entry.id)).map((entry) => entry.id);
      if (state.offerShiftIds.length === 0 && state.offerEntryIds.length === 0) state.uploadDecision = "empty";
    }
    const merged = mergeBooks(localBook, remote, mergeOptions());
    state.lastSyncedAt = new Date().toISOString();
    if (sameSnapshot(localBook, merged)) return false;
    await local.replaceAll(merged);
    return true;
  }

  async function push() {
    const runnable = runnableOps(state);
    if (runnable.length === 0) return;
    const full = runnable.filter((op) => op.kind === "replace-all" || op.kind === "clear-all");
    const ordered = full.length > 0 ? [full[full.length - 1]!] : [...runnable].sort((left, right) => rank(left) - rank(right));
    for (const op of ordered) {
      await applyOp(op);
      state.outbox = state.outbox.filter((item) => item !== op);
      await saveState();
    }
  }

  async function applyOp(op: OutboxOp) {
    if (op.kind === "clear-all") {
      await cloud.clearAll();
      state.heldShiftIds = [];
      state.heldEntryIds = [];
      return;
    }
    if (op.kind === "replace-all") {
      const snapshot = await readSnapshot(local);
      const heldShifts = new Set(state.heldShiftIds);
      const heldEntries = new Set(state.heldEntryIds);
      await cloud.replaceAll({
        shifts: snapshot.shifts.filter((shift) => !heldShifts.has(shift.id)),
        entries: snapshot.entries.filter((entry) => !heldEntries.has(entry.id)),
      });
      return;
    }
    if (op.kind === "delete-shift") {
      await cloud.deleteShift(op.shiftId);
      return;
    }
    if (op.kind === "delete-entry") {
      await cloud.deleteEntry(op.entryId);
      return;
    }
    if (op.kind === "upsert-shift") {
      const shift = await local.getShift(op.shiftId);
      if (shift) await cloud.upsertShift(shift);
      return;
    }
    const entry = await local.getEntry(op.entryId);
    if (entry) await cloud.upsertEntry(entry);
  }

  async function pushAndPull() {
    try {
      await push();
      const changed = await pull();
      lastError = null;
      await saveState();
      emit(changed);
    } catch (error) {
      lastError = error instanceof Error && error.message ? error.message : "Could not sync.";
      await saveState();
      emit(false);
    }
  }

  async function queue(op: OutboxOp, decision?: UploadDecision) {
    if (decision) state.uploadDecision = decision;
    state.outbox = enqueue(state.outbox, op);
    await saveState();
  }

  const repo: SyncedRepository = {
    status,
    async start() {
      await exclusive(async () => {
        state = (await syncStore.load(userId)) ?? freshSyncState(userId);
        try {
          const changed = await pull();
          if (state.uploadDecision !== "pending") await push();
          lastError = null;
          await saveState();
          emit(changed);
        } catch (error) {
          lastError = error instanceof Error && error.message ? error.message : "Could not sync.";
          await saveState();
          emit(false);
        }
      });
    },
    async flush() {
      await exclusive(() => pushAndPull());
    },
    async acceptUpload() {
      await exclusive(async () => {
        const snapshot = await readSnapshot(local);
        state.uploadDecision = "accepted";
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        const deletes = state.outbox.filter((op) => op.kind === "delete-shift" || op.kind === "delete-entry");
        state.outbox = [
          ...deletes,
          ...snapshot.shifts.map((shift) => ({ kind: "upsert-shift" as const, shiftId: shift.id })),
          ...snapshot.entries.map((entry) => ({ kind: "upsert-entry" as const, entryId: entry.id })),
        ];
        await saveState();
        emit(false);
      });
      await repo.flush();
    },
    async declineUpload() {
      await exclusive(async () => {
        const offerShifts = new Set(state.offerShiftIds ?? []);
        const offerEntries = new Set(state.offerEntryIds ?? []);
        state.heldShiftIds = [...offerShifts];
        state.heldEntryIds = [...offerEntries];
        state.uploadDecision = "declined";
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.outbox = state.outbox.filter((op) => {
          if (op.kind === "upsert-shift" || op.kind === "delete-shift") return !offerShifts.has(op.shiftId);
          if (op.kind === "upsert-entry" || op.kind === "delete-entry") return !offerEntries.has(op.entryId);
          return true;
        });
        await saveState();
        emit(false);
      });
      await repo.flush();
    },
    async uploadHeld() {
      await exclusive(async () => {
        const snapshot = await readSnapshot(local);
        const heldShifts = new Set(state.heldShiftIds);
        const heldEntries = new Set(state.heldEntryIds);
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        for (const shift of snapshot.shifts) {
          if (heldShifts.has(shift.id)) state.outbox = enqueue(state.outbox, { kind: "upsert-shift", shiftId: shift.id });
        }
        for (const entry of snapshot.entries) {
          if (heldEntries.has(entry.id)) state.outbox = enqueue(state.outbox, { kind: "upsert-entry", entryId: entry.id });
        }
        await saveState();
        emit(false);
      });
      await repo.flush();
    },
    listShifts: () => local.listShifts(),
    getShift: (id) => local.getShift(id),
    async createShift(input) {
      return exclusive(() => writeShift(null, input));
    },
    async updateShift(id, input) {
      return exclusive(() => writeShift(id, input));
    },
    async deleteShift(id) {
      await exclusive(async () => {
        await local.deleteShift(id);
        if (state.heldShiftIds.includes(id)) {
          releaseHold("shift", id);
          state.outbox = state.outbox.filter((op) => !((op.kind === "upsert-shift" || op.kind === "delete-shift") && op.shiftId === id));
        } else {
          state.outbox = enqueue(state.outbox, { kind: "delete-shift", shiftId: id });
        }
        dropOffer("shift", id);
        await saveState();
      });
    },
    listEntries: () => local.listEntries(),
    getEntry: (id) => local.getEntry(id),
    async createEntry(input) {
      return exclusive(() => writeEntry(null, input));
    },
    async updateEntry(id, input) {
      return exclusive(() => writeEntry(id, input));
    },
    async deleteEntry(id) {
      await exclusive(async () => {
        await local.deleteEntry(id);
        if (state.heldEntryIds.includes(id)) {
          releaseHold("entry", id);
          state.outbox = state.outbox.filter((op) => !((op.kind === "upsert-entry" || op.kind === "delete-entry") && op.entryId === id));
        } else {
          state.outbox = enqueue(state.outbox, { kind: "delete-entry", entryId: id });
        }
        dropOffer("entry", id);
        await saveState();
      });
    },
    async replaceAll(snapshot) {
      await exclusive(async () => {
        await local.replaceAll(snapshot);
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        await queue({ kind: "replace-all" }, state.uploadDecision === "pending" ? "accepted" : undefined);
      });
    },
    async clearAll() {
      await exclusive(async () => {
        await local.clearAll();
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.uploadDecision = state.uploadDecision === "pending" ? "accepted" : state.uploadDecision;
        state.outbox = [{ kind: "clear-all" }];
        await saveState();
      });
    },
  };

  async function writeShift(id: string | null, input: NewShift): Promise<Shift> {
    const shift = id ? await local.updateShift(id, input) : await local.createShift(input);
    releaseHold("shift", shift.id);
    state.outbox = enqueue(state.outbox, { kind: "upsert-shift", shiftId: shift.id });
    await saveState();
    return shift;
  }

  async function writeEntry(id: string | null, input: NewTipEntry): Promise<TipEntry> {
    const entry = id ? await local.updateEntry(id, input) : await local.createEntry(input);
    releaseHold("entry", entry.id);
    if (entry.shiftId && state.heldShiftIds.includes(entry.shiftId)) {
      releaseHold("shift", entry.shiftId);
      state.outbox = enqueue(state.outbox, { kind: "upsert-shift", shiftId: entry.shiftId });
    }
    state.outbox = enqueue(state.outbox, { kind: "upsert-entry", entryId: entry.id });
    await saveState();
    return entry;
  }

  return repo;
}

function runnableOps(state: SyncState): OutboxOp[] {
  const pending = state.uploadDecision === "pending";
  const heldShifts = new Set(state.heldShiftIds);
  const heldEntries = new Set(state.heldEntryIds);
  const offerShifts = new Set(state.offerShiftIds ?? []);
  const offerEntries = new Set(state.offerEntryIds ?? []);
  return state.outbox.filter((op) => {
    if (op.kind === "replace-all" || op.kind === "clear-all") return true;
    if (op.kind === "upsert-shift" || op.kind === "delete-shift") {
      if (heldShifts.has(op.shiftId)) return false;
      if (pending && offerShifts.has(op.shiftId)) return false;
    }
    if (op.kind === "upsert-entry" || op.kind === "delete-entry") {
      if (heldEntries.has(op.entryId)) return false;
      if (pending && offerEntries.has(op.entryId)) return false;
    }
    return true;
  });
}

function idsOf(outbox: OutboxOp[], kind: "delete-shift" | "delete-entry" | "upsert-shift" | "upsert-entry"): string[] {
  return outbox.flatMap((op) => {
    if (op.kind !== kind) return [];
    return "shiftId" in op ? [op.shiftId] : [op.entryId];
  });
}

function rank(op: OutboxOp): number {
  if (op.kind === "clear-all" || op.kind === "replace-all") return 0;
  if (op.kind === "delete-entry") return 1;
  if (op.kind === "delete-shift") return 2;
  if (op.kind === "upsert-shift") return 3;
  return 4;
}

import type { TillRepository } from "@/data/repository";
import type { CloudBook } from "@/data/sync/cloud";
import { mergeBooks, type MergeOptions } from "@/data/sync/merge";
import { enqueue, type OutboxOp } from "@/data/sync/outbox";
import { readSnapshot, sameSnapshot } from "@/data/sync/snapshot";
import { freshSyncState, type SyncState, type SyncStore, type UploadDecision } from "@/data/sync/state";
import type { NewServiceDay, NewShift, NewTipEntry, ServiceDay, Shift, TillSnapshot, TipEntry } from "@/data/types";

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
  let flight: Promise<void> | null = null;
  let again = false;

  function localLock<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function scheduleSync(): Promise<void> {
    again = true;
    if (!flight) {
      flight = (async () => {
        try {
          do {
            again = false;
            await runOnce();
          } while (again);
        } finally {
          flight = null;
        }
      })();
    }
    return flight;
  }

  function status(): SyncSnapshot {
    const offerShifts = state.offerShiftIds;
    const offerEntries = state.offerEntryIds;
    const offerDays = state.offerDayDates ?? [];
    const offerUpload =
      state.uploadDecision === "pending" &&
      offerShifts !== null &&
      offerEntries !== null &&
      (offerShifts.length > 0 || offerEntries.length > 0 || offerDays.length > 0);
    return {
      mode: "cloud",
      pending: state.outbox.length,
      heldCount: state.heldShiftIds.length + state.heldEntryIds.length + state.heldDayDates.length,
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

  function releaseHold(kind: "shift" | "entry" | "day", id: string) {
    if (kind === "shift") state.heldShiftIds = state.heldShiftIds.filter((item) => item !== id);
    else if (kind === "entry") state.heldEntryIds = state.heldEntryIds.filter((item) => item !== id);
    else state.heldDayDates = state.heldDayDates.filter((item) => item !== id);
  }

  function dropOffer(kind: "shift" | "entry" | "day", id: string) {
    if (kind === "shift" && state.offerShiftIds) state.offerShiftIds = state.offerShiftIds.filter((item) => item !== id);
    if (kind === "entry" && state.offerEntryIds) state.offerEntryIds = state.offerEntryIds.filter((item) => item !== id);
    if (kind === "day" && state.offerDayDates) state.offerDayDates = state.offerDayDates.filter((item) => item !== id);
    if (
      state.uploadDecision === "pending" &&
      state.offerShiftIds &&
      state.offerEntryIds &&
      state.offerShiftIds.length === 0 &&
      state.offerEntryIds.length === 0 &&
      (state.offerDayDates ?? []).length === 0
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
      keepDayDates: [...state.heldDayDates, ...(pending ? (state.offerDayDates ?? []) : [])],
      deletedShiftIds: idsOf(state.outbox, "delete-shift"),
      deletedEntryIds: idsOf(state.outbox, "delete-entry"),
      deletedDayDates: [],
      pendingShiftIds: idsOf(state.outbox, "upsert-shift"),
      pendingEntryIds: idsOf(state.outbox, "upsert-entry"),
      pendingDayDates: datesOf(state.outbox, "upsert-day"),
    };
  }

  async function pullRemote(): Promise<boolean> {
    const cached = await localLock(() => readSnapshot(local));
    const remote = await cloud.fetchAll(cached);
    return localLock(async () => {
      const localBook = await readSnapshot(local);
      if (state.uploadDecision === "pending" && state.offerShiftIds === null) {
        const localShiftIds = new Set(localBook.shifts.map((shift) => shift.id));
        const localEntryIds = new Set(localBook.entries.map((entry) => entry.id));
        const localDayDates = new Set((localBook.days ?? []).map((day) => day.date));
        const remoteShiftIds = new Set(remote.shifts.map((shift) => shift.id));
        const remoteEntryIds = new Set(remote.entries.map((entry) => entry.id));
        const remoteDayDates = new Set((remote.days ?? []).map((day) => day.date));
        state.offerShiftIds = (state.legacyShiftIds ?? []).filter((id) => localShiftIds.has(id) && !remoteShiftIds.has(id));
        state.offerEntryIds = (state.legacyEntryIds ?? []).filter((id) => localEntryIds.has(id) && !remoteEntryIds.has(id));
        state.offerDayDates = (state.legacyDayDates ?? []).filter((date) => localDayDates.has(date) && !remoteDayDates.has(date));
        if (state.offerShiftIds.length === 0 && state.offerEntryIds.length === 0 && state.offerDayDates.length === 0) {
          state.uploadDecision = "empty";
        }
      }
      const merged = mergeBooks(localBook, remote, mergeOptions());
      state.lastSyncedAt = new Date().toISOString();
      await saveState();
      if (sameSnapshot(localBook, merged)) return false;
      await local.replaceAll(merged);
      return true;
    });
  }

  async function pushOutbox() {
    const planned = await localLock(planLocked);
    for (const item of planned) {
      await sendPlanned(item);
      await localLock(async () => {
        if (!state.outbox.includes(item.op)) return;
        state.outbox = state.outbox.filter((op) => op !== item.op);
        if (item.kind === "clear-all" || item.kind === "replace-all") {
          state.heldShiftIds = [];
          state.heldEntryIds = [];
          state.heldDayDates = [];
        }
        await saveState();
      });
    }
  }

  async function planLocked(): Promise<Planned[]> {
    const parents = new Map((await local.listEntries()).map((entry) => [entry.id, entry.shiftId]));
    const runnable = runnableOps(state, parents);
    if (runnable.length === 0) return [];
    const full = runnable.filter((op) => op.kind === "replace-all" || op.kind === "clear-all");
    const ordered = full.length > 0 ? [full[full.length - 1]!] : [...runnable].sort((left, right) => rank(left) - rank(right));
    const planned: Planned[] = [];
    for (const op of ordered) {
      if (op.kind === "clear-all") {
        planned.push({ op, kind: "clear-all" });
      } else if (op.kind === "replace-all") {
        const snapshot = await readSnapshot(local);
        const heldShifts = new Set(state.heldShiftIds);
        const heldEntries = new Set(state.heldEntryIds);
        const heldDays = new Set(state.heldDayDates);
        planned.push({
          op,
          kind: "replace-all",
          snapshot: {
            shifts: snapshot.shifts.filter((shift) => !heldShifts.has(shift.id)),
            entries: snapshot.entries.filter((entry) => !heldEntries.has(entry.id)),
            days: (snapshot.days ?? []).filter((day) => !heldDays.has(day.date)),
          },
        });
      } else if (op.kind === "delete-shift") {
        planned.push({ op, kind: "delete-shift", id: op.shiftId });
      } else if (op.kind === "delete-entry") {
        planned.push({ op, kind: "delete-entry", id: op.entryId });
      } else if (op.kind === "upsert-shift") {
        const shift = await local.getShift(op.shiftId);
        if (shift) planned.push({ op, kind: "upsert-shift", shift });
      } else if (op.kind === "upsert-day") {
        const day = await local.getDay(op.date);
        if (day) planned.push({ op, kind: "upsert-day", day });
      } else {
        const entry = await local.getEntry(op.entryId);
        if (entry) planned.push({ op, kind: "upsert-entry", entry });
      }
    }
    return planned;
  }

  async function sendPlanned(item: Planned) {
    if (item.kind === "clear-all") {
      await cloud.clearAll();
      return;
    }
    if (item.kind === "replace-all") {
      await cloud.replaceAll(item.snapshot);
      return;
    }
    if (item.kind === "delete-shift") {
      await cloud.deleteShift(item.id);
      return;
    }
    if (item.kind === "delete-entry") {
      await cloud.deleteEntry(item.id);
      return;
    }
    if (item.kind === "upsert-shift") {
      await cloud.upsertShift(item.shift);
      return;
    }
    if (item.kind === "upsert-day") {
      await cloud.upsertDay(item.day);
      return;
    }
    await cloud.upsertEntry(item.entry);
  }

  async function runOnce() {
    const message = (error: unknown) => (error instanceof Error && error.message ? error.message : "Could not sync.");
    if (hasFull(state)) {
      try {
        await pushOutbox();
      } catch (error) {
        lastError = message(error);
        await localLock(saveState);
        emit(false);
        return;
      }
    }
    let changed = false;
    try {
      changed = await pullRemote();
    } catch (error) {
      lastError = message(error);
      await localLock(saveState);
      emit(false);
      return;
    }
    try {
      await pushOutbox();
      lastError = null;
    } catch (error) {
      lastError = message(error);
      if (!hasFull(state)) {
        try {
          changed = (await pullRemote()) || changed;
        } catch {
          // Keep the upload error. The queued change is still in the outbox.
        }
      }
    }
    await localLock(saveState);
    emit(changed);
  }

  async function queue(op: OutboxOp, decision?: UploadDecision) {
    if (decision) state.uploadDecision = decision;
    state.outbox = enqueue(state.outbox, op);
    await saveState();
  }

  const repo: SyncedRepository = {
    status,
    async start() {
      await localLock(async () => {
        state = (await syncStore.load(userId)) ?? freshSyncState(userId);
        if (state.legacyShiftIds === null || state.legacyEntryIds === null || state.legacyDayDates === null) {
          const snapshot = await readSnapshot(local);
          if (state.legacyShiftIds === null) state.legacyShiftIds = snapshot.shifts.map((shift) => shift.id);
          if (state.legacyEntryIds === null) state.legacyEntryIds = snapshot.entries.map((entry) => entry.id);
          if (state.legacyDayDates === null) state.legacyDayDates = (snapshot.days ?? []).map((day) => day.date);
          await saveState();
        }
      });
      await scheduleSync();
    },
    async flush() {
      await scheduleSync();
    },
    async acceptUpload() {
      await localLock(async () => {
        const snapshot = await readSnapshot(local);
        state.uploadDecision = "accepted";
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.heldDayDates = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.offerDayDates = [];
        const deletes = state.outbox.filter((op) => op.kind === "delete-shift" || op.kind === "delete-entry");
        state.outbox = [
          ...deletes,
          ...snapshot.shifts.map((shift) => ({ kind: "upsert-shift" as const, shiftId: shift.id })),
          ...snapshot.entries.map((entry) => ({ kind: "upsert-entry" as const, entryId: entry.id })),
          ...(snapshot.days ?? []).map((day) => ({ kind: "upsert-day" as const, date: day.date })),
        ];
        await saveState();
        emit(false);
      });
      await scheduleSync();
    },
    async declineUpload() {
      await localLock(async () => {
        const offerShifts = new Set(state.offerShiftIds ?? []);
        const offerEntries = new Set(state.offerEntryIds ?? []);
        const offerDays = new Set(state.offerDayDates ?? []);
        state.heldShiftIds = [...offerShifts];
        state.heldEntryIds = [...offerEntries];
        state.heldDayDates = [...offerDays];
        state.uploadDecision = "declined";
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.offerDayDates = [];
        state.outbox = state.outbox.filter((op) => {
          if (op.kind === "upsert-shift" || op.kind === "delete-shift") return !offerShifts.has(op.shiftId);
          if (op.kind === "upsert-entry" || op.kind === "delete-entry") return !offerEntries.has(op.entryId);
          if (op.kind === "upsert-day") return !offerDays.has(op.date);
          return true;
        });
        await saveState();
        emit(false);
      });
      await scheduleSync();
    },
    async uploadHeld() {
      await localLock(async () => {
        const snapshot = await readSnapshot(local);
        const heldShifts = new Set(state.heldShiftIds);
        const heldEntries = new Set(state.heldEntryIds);
        const heldDays = new Set(state.heldDayDates);
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.heldDayDates = [];
        for (const shift of snapshot.shifts) {
          if (heldShifts.has(shift.id)) state.outbox = enqueue(state.outbox, { kind: "upsert-shift", shiftId: shift.id });
        }
        for (const entry of snapshot.entries) {
          if (heldEntries.has(entry.id)) state.outbox = enqueue(state.outbox, { kind: "upsert-entry", entryId: entry.id });
        }
        for (const day of snapshot.days ?? []) {
          if (heldDays.has(day.date)) state.outbox = enqueue(state.outbox, { kind: "upsert-day", date: day.date });
        }
        await saveState();
        emit(false);
      });
      await scheduleSync();
    },
    listShifts: () => local.listShifts(),
    getShift: (id) => local.getShift(id),
    async createShift(input) {
      return localLock(() => writeShift(null, input));
    },
    async updateShift(id, input) {
      return localLock(() => writeShift(id, input));
    },
    async deleteShift(id) {
      await localLock(async () => {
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
    listDays: () => local.listDays(),
    getDay: (date) => local.getDay(date),
    async saveDay(input) {
      return localLock(() => writeDay(input));
    },
    listEntries: () => local.listEntries(),
    getEntry: (id) => local.getEntry(id),
    async createEntry(input) {
      return localLock(() => writeEntry(null, input));
    },
    async updateEntry(id, input) {
      return localLock(() => writeEntry(id, input));
    },
    async deleteEntry(id) {
      await localLock(async () => {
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
      await localLock(async () => {
        await local.replaceAll(snapshot);
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.heldDayDates = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.offerDayDates = [];
        await queue({ kind: "replace-all" }, state.uploadDecision === "pending" ? "accepted" : undefined);
      });
    },
    async clearAll() {
      await localLock(async () => {
        await local.clearAll();
        state.heldShiftIds = [];
        state.heldEntryIds = [];
        state.heldDayDates = [];
        state.offerShiftIds = [];
        state.offerEntryIds = [];
        state.offerDayDates = [];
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

  async function writeDay(input: NewServiceDay): Promise<ServiceDay> {
    const day = await local.saveDay(input);
    releaseHold("day", day.date);
    state.outbox = enqueue(state.outbox, { kind: "upsert-day", date: day.date });
    await saveState();
    return day;
  }

  async function writeEntry(id: string | null, input: NewTipEntry): Promise<TipEntry> {
    const entry = id ? await local.updateEntry(id, input) : await local.createEntry(input);
    releaseHold("entry", entry.id);
    if (entry.shiftId && state.offerShiftIds?.includes(entry.shiftId)) {
      const offered = new Set(state.offerEntryIds ?? []);
      offered.add(entry.id);
      state.offerEntryIds = [...offered];
      state.outbox = state.outbox.filter((op) => !(op.kind === "upsert-entry" && op.entryId === entry.id));
      await saveState();
      return entry;
    }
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

type Planned =
  | { op: OutboxOp; kind: "clear-all" }
  | { op: OutboxOp; kind: "replace-all"; snapshot: TillSnapshot }
  | { op: OutboxOp; kind: "delete-shift"; id: string }
  | { op: OutboxOp; kind: "delete-entry"; id: string }
  | { op: OutboxOp; kind: "upsert-shift"; shift: Shift }
  | { op: OutboxOp; kind: "upsert-day"; day: ServiceDay }
  | { op: OutboxOp; kind: "upsert-entry"; entry: TipEntry };

function hasFull(state: SyncState): boolean {
  return state.outbox.some((op) => op.kind === "replace-all" || op.kind === "clear-all");
}

function runnableOps(state: SyncState, parents: ReadonlyMap<string, string | null>): OutboxOp[] {
  if (state.uploadDecision === "pending" && state.offerShiftIds === null) {
    const legacyShifts = new Set(state.legacyShiftIds ?? []);
    const legacyEntries = new Set(state.legacyEntryIds ?? []);
    const legacyDays = new Set(state.legacyDayDates ?? []);
    return state.outbox.filter((op) => {
      if (op.kind === "replace-all" || op.kind === "clear-all") return true;
      if ((op.kind === "upsert-shift" || op.kind === "delete-shift") && legacyShifts.has(op.shiftId)) return false;
      if ((op.kind === "upsert-entry" || op.kind === "delete-entry") && legacyEntries.has(op.entryId)) return false;
      if (op.kind === "upsert-day" && legacyDays.has(op.date)) return false;
      return true;
    });
  }
  const pending = state.uploadDecision === "pending";
  const heldShifts = new Set(state.heldShiftIds);
  const heldEntries = new Set(state.heldEntryIds);
  const heldDays = new Set(state.heldDayDates);
  const offerShifts = new Set(state.offerShiftIds ?? []);
  const offerEntries = new Set(state.offerEntryIds ?? []);
  const offerDays = new Set(state.offerDayDates ?? []);
  return state.outbox.filter((op) => {
    if (op.kind === "replace-all" || op.kind === "clear-all") return true;
    if (op.kind === "upsert-shift" || op.kind === "delete-shift") {
      if (heldShifts.has(op.shiftId)) return false;
      if (pending && offerShifts.has(op.shiftId)) return false;
    }
    if (op.kind === "upsert-entry" || op.kind === "delete-entry") {
      if (heldEntries.has(op.entryId)) return false;
      if (pending && offerEntries.has(op.entryId)) return false;
      const parent = parents.get(op.entryId);
      if (parent && heldShifts.has(parent)) return false;
      if (pending && parent && offerShifts.has(parent)) return false;
    }
    if (op.kind === "upsert-day") {
      if (heldDays.has(op.date)) return false;
      if (pending && offerDays.has(op.date)) return false;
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

function datesOf(outbox: OutboxOp[], kind: "upsert-day"): string[] {
  return outbox.flatMap((op) => (op.kind === kind ? [op.date] : []));
}

function rank(op: OutboxOp): number {
  if (op.kind === "clear-all" || op.kind === "replace-all") return 0;
  if (op.kind === "delete-entry") return 1;
  if (op.kind === "delete-shift") return 2;
  if (op.kind === "upsert-shift") return 3;
  if (op.kind === "upsert-day") return 4;
  return 5;
}

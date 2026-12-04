import type { OutboxOp } from "@/data/sync/outbox";

export type UploadDecision = "pending" | "accepted" | "declined" | "empty";

export type SyncState = {
  userId: string;
  uploadDecision: UploadDecision;
  /** Rows already on the device when this account first opened the book. Null until that moment is recorded. */
  legacyShiftIds: string[] | null;
  legacyEntryIds: string[] | null;
  legacyDayDates: string[] | null;
  /** Null until the first successful pull decides which legacy rows are not in the account yet. */
  offerShiftIds: string[] | null;
  offerEntryIds: string[] | null;
  offerDayDates: string[] | null;
  heldShiftIds: string[];
  heldEntryIds: string[];
  heldDayDates: string[];
  outbox: OutboxOp[];
  lastSyncedAt: string | null;
};

export type SyncStore = {
  load(userId: string): Promise<SyncState | null>;
  save(state: SyncState): Promise<void>;
};

const DECISIONS = new Set<UploadDecision>(["pending", "accepted", "declined", "empty"]);

export function freshSyncState(userId: string): SyncState {
  return {
    userId,
    uploadDecision: "pending",
    legacyShiftIds: null,
    legacyEntryIds: null,
    legacyDayDates: null,
    offerShiftIds: null,
    offerEntryIds: null,
    offerDayDates: null,
    heldShiftIds: [],
    heldEntryIds: [],
    heldDayDates: [],
    outbox: [],
    lastSyncedAt: null,
  };
}

export function parseSyncState(raw: string, userId: string): SyncState {
  try {
    return normalizeSyncState(JSON.parse(raw) as unknown, userId);
  } catch {
    return freshSyncState(userId);
  }
}

export function normalizeSyncState(value: unknown, userId: string): SyncState {
  const fresh = freshSyncState(userId);
  if (!value || typeof value !== "object") return fresh;
  const record = value as Partial<SyncState>;
  const decision = DECISIONS.has(record.uploadDecision as UploadDecision) ? (record.uploadDecision as UploadDecision) : "pending";
  return {
    userId,
    uploadDecision: decision,
    legacyShiftIds: nullableIds(record.legacyShiftIds),
    legacyEntryIds: nullableIds(record.legacyEntryIds),
    legacyDayDates: nullableIds(record.legacyDayDates),
    offerShiftIds: nullableIds(record.offerShiftIds),
    offerEntryIds: nullableIds(record.offerEntryIds),
    offerDayDates: nullableIds(record.offerDayDates),
    heldShiftIds: stringList(record.heldShiftIds),
    heldEntryIds: stringList(record.heldEntryIds),
    heldDayDates: stringList(record.heldDayDates),
    outbox: Array.isArray(record.outbox) ? record.outbox.map(parseOp).filter((op): op is OutboxOp => op !== null) : [],
    lastSyncedAt: typeof record.lastSyncedAt === "string" ? record.lastSyncedAt : null,
  };
}

export function createMemorySyncStore(storage: Pick<Storage, "getItem" | "setItem"> | null, key = "till.sync.v1"): SyncStore {
  const saved = storage?.getItem(key);
  const byUser = new Map<string, SyncState>();
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const userId = (item as { userId?: unknown }).userId;
          if (typeof userId !== "string" || userId.length === 0) continue;
          byUser.set(userId, normalizeSyncState(item, userId));
        }
      }
    } catch {
      byUser.clear();
    }
  }

  const persist = () => {
    storage?.setItem(key, JSON.stringify([...byUser.values()]));
  };

  return {
    async load(userId) {
      const state = byUser.get(userId);
      return state ? normalizeSyncState(state, userId) : null;
    },
    async save(state) {
      byUser.set(state.userId, normalizeSyncState(state, state.userId));
      persist();
    },
  };
}

function nullableIds(value: unknown): string[] | null {
  if (value == null) return null;
  return stringList(value);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseOp(value: unknown): OutboxOp | null {
  if (!value || typeof value !== "object") return null;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "replace-all" || kind === "clear-all") return { kind };
  if (kind === "upsert-shift" || kind === "delete-shift") {
    const shiftId = (value as { shiftId?: unknown }).shiftId;
    return typeof shiftId === "string" ? { kind, shiftId } : null;
  }
  if (kind === "upsert-entry" || kind === "delete-entry") {
    const entryId = (value as { entryId?: unknown }).entryId;
    return typeof entryId === "string" ? { kind, entryId } : null;
  }
  if (kind === "upsert-day") {
    const date = (value as { date?: unknown }).date;
    return typeof date === "string" ? { kind, date } : null;
  }
  return null;
}

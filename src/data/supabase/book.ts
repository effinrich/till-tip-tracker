import type { SupabaseClient } from "@supabase/supabase-js";

import { decodeBase64, encodeBase64 } from "@/data/base64";
import type { CloudBook } from "@/data/sync/cloud";
import type { TipEntry } from "@/data/types";
import { dayFromRow, dayToRow, entryFromRow, entryToRow, receiptPath, receiptToRow, shiftFromRow, shiftToRow, tipOutToRow, tipOutsFromRows, type EntryRow, type ReceiptRow, type ServiceDayRow, type ShiftRow, type TipOutRow } from "@/data/supabase/rows";

const BUCKET = "receipts";

type QueryError = { message: string } | null;
export type QueryResult<T> = { data: T; error: QueryError };

/**
 * The slice of supabase-js this book uses. The real client satisfies it;
 * tests pass a fake with the same chain.
 */
export type TillSupabase = {
  from(table: string): TillQuery;
  storage: {
    from(bucket: string): {
      upload(path: string, body: Uint8Array, options: { contentType: string; upsert: boolean }): Promise<QueryResult<unknown>>;
      download(path: string): Promise<QueryResult<Blob | null>>;
      remove(paths: string[]): Promise<QueryResult<unknown>>;
      list(folder: string, options?: { limit?: number; offset?: number }): Promise<QueryResult<{ name: string }[] | null>>;
    };
  };
};

type TillFilter = {
  eq(column: string, value: string): Promise<QueryResult<unknown>>;
};

export type TillPage = {
  order(column: string): TillPage;
  range(from: number, to: number): Promise<QueryResult<unknown[] | null>>;
} & PromiseLike<QueryResult<unknown[] | null>>;

type TillQuery = {
  select(columns?: string): TillPage;
  upsert(row: Record<string, unknown> | Record<string, unknown>[], options?: { onConflict?: string }): Promise<QueryResult<unknown>>;
  update(row: Record<string, unknown>): TillFilter;
  delete(): TillFilter;
};

const DEFAULT_PAGE = 1000;

export function createSupabaseBook(client: TillSupabase, userId: string, pageSize = DEFAULT_PAGE): CloudBook {
  return {
    async fetchAll(cached) {
      const shifts = await selectAll<ShiftRow>(client, "shifts", "*", "id", pageSize, "Could not load shifts.");
      const tipOuts = tipOutsFromRows(await selectAll<TipOutRow>(client, "tip_outs", "*", "id", pageSize, "Could not load tip-outs."));
      const days = await selectAll<ServiceDayRow>(client, "service_days", "*", "id", pageSize, "Could not load days.");
      const entries = await selectAll<EntryRow>(client, "tip_entries", "*", "id", pageSize, "Could not load checks.");
      const receipts = await selectAll<Pick<ReceiptRow, "entry_id" | "storage_path" | "updated_at">>(
        client,
        "receipts",
        "entry_id, storage_path, updated_at",
        "entry_id",
        pageSize,
        "Could not load receipts.",
      );
      const cachedById = new Map((cached?.entries ?? []).map((entry) => [entry.id, entry]));
      const photos = new Map<string, string>();
      for (const receipt of receipts) {
        const remote = entries.find((entry) => entry.id === receipt.entry_id);
        const local = cachedById.get(receipt.entry_id);
        if (local?.receiptBase64 && remote && sameInstant(remote.updated_at, local.updatedAt)) {
          photos.set(receipt.entry_id, local.receiptBase64);
          continue;
        }
        const downloaded = unwrap(await client.storage.from(BUCKET).download(receipt.storage_path), "Could not download a receipt.");
        if (!downloaded) throw new Error("Could not download a receipt.");
        const bytes = new Uint8Array(await downloaded.arrayBuffer());
        photos.set(receipt.entry_id, encodeBase64(bytes));
      }
      return {
        shifts: shifts.map((row) => shiftFromRow(row, tipOuts.get(row.id) ?? [])),
        entries: entries.map((row) => entryFromRow(row, photos.get(row.id) ?? null)),
        days: days.map(dayFromRow),
      };
    },
    async upsertShift(shift) {
      unwrap(await client.from("shifts").upsert(asRow(shiftToRow(shift, userId)), { onConflict: "id" }), "Could not save that shift.");
      unwrap(await client.from("tip_outs").delete().eq("shift_id", shift.id), "Could not update tip-outs.");
      for (const tipOut of shift.tipOuts ?? []) {
        unwrap(
          await client.from("tip_outs").upsert(asRow(tipOutToRow(shift, tipOut, userId)), { onConflict: "id" }),
          "Could not save a tip-out.",
        );
      }
    },
    async deleteShift(id) {
      const now = new Date().toISOString();
      unwrap(
        await client.from("tip_entries").update({ shift_id: null, updated_at: now }).eq("shift_id", id),
        "Could not detach checks from that shift.",
      );
      unwrap(await client.from("tip_outs").delete().eq("shift_id", id), "Could not delete tip-outs.");
      unwrap(await client.from("shifts").delete().eq("id", id), "Could not delete that shift.");
    },
    async upsertDay(day) {
      unwrap(await client.from("service_days").upsert(asRow(dayToRow(day, userId)), { onConflict: "id" }), "Could not save that day.");
    },
    async upsertEntry(entry) {
      unwrap(await client.from("tip_entries").upsert(asRow(entryToRow(entry, userId)), { onConflict: "id" }), "Could not save that check.");
      await writeReceipt(client, entry, userId);
    },
    async deleteEntry(id) {
      await removeReceipt(client, userId, id);
      unwrap(await client.from("tip_entries").delete().eq("id", id), "Could not delete that check.");
    },
    async replaceAll(snapshot) {
      const currentShifts = await selectAll<{ id: string }>(client, "shifts", "id", "id", pageSize, "Could not load shifts.");
      const currentEntries = await selectAll<{ id: string }>(client, "tip_entries", "id", "id", pageSize, "Could not load checks.");
      const currentDays = await selectAll<{ id: string; date: string }>(client, "service_days", "id, date", "id", pageSize, "Could not load days.");
      const nextShifts = new Set(snapshot.shifts.map((shift) => shift.id));
      const nextEntries = new Set(snapshot.entries.map((entry) => entry.id));
      const nextDates = new Set((snapshot.days ?? []).map((day) => day.date));
      for (const entry of currentEntries) {
        if (!nextEntries.has(entry.id)) await this.deleteEntry(entry.id);
      }
      for (const shift of currentShifts) {
        if (!nextShifts.has(shift.id)) await this.deleteShift(shift.id);
      }
      for (const day of currentDays) {
        if (!nextDates.has(day.date)) {
          unwrap(await client.from("service_days").delete().eq("id", day.id), "Could not delete a day.");
        }
      }
      for (const shift of snapshot.shifts) await this.upsertShift(shift);
      for (const entry of snapshot.entries) await this.upsertEntry(entry);
      for (const day of snapshot.days ?? []) await this.upsertDay(day);
    },
    async clearAll() {
      await removeFolder(client, userId);
      unwrap(await client.from("tip_outs").delete().eq("user_id", userId), "Could not clear tip-outs.");
      unwrap(await client.from("service_days").delete().eq("user_id", userId), "Could not clear days.");
      unwrap(await client.from("tip_entries").delete().eq("user_id", userId), "Could not clear checks.");
      unwrap(await client.from("shifts").delete().eq("user_id", userId), "Could not clear shifts.");
    },
  };
}

export function asTillSupabase(client: SupabaseClient): TillSupabase {
  return client as unknown as TillSupabase;
}

async function writeReceipt(client: TillSupabase, entry: TipEntry, userId: string): Promise<void> {
  const path = receiptPath(userId, entry.id);
  if (!entry.receiptBase64) {
    await removeReceipt(client, userId, entry.id);
    return;
  }
  const bytes = decodeBase64(entry.receiptBase64);
  unwrap(
    await client.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: true }),
    "Could not upload that receipt.",
  );
  unwrap(
    await client.from("receipts").upsert(asRow(receiptToRow(entry, userId, bytes.byteLength)), { onConflict: "entry_id" }),
    "Could not save receipt details.",
  );
}

async function removeReceipt(client: TillSupabase, userId: string, entryId: string): Promise<void> {
  const path = receiptPath(userId, entryId);
  unwrapMissing(await client.storage.from(BUCKET).remove([path]), "Could not remove that receipt.");
  unwrapMissing(await client.from("receipts").delete().eq("entry_id", entryId), "Could not remove receipt details.");
}

async function removeFolder(client: TillSupabase, userId: string): Promise<void> {
  const paths: string[] = [];
  for (let offset = 0; offset < 20_000; offset += 1000) {
    const page = unwrap(await client.storage.from(BUCKET).list(userId, { limit: 1000, offset }), "Could not list receipts.") ?? [];
    for (const file of page) paths.push(`${userId}/${file.name}`);
    if (page.length < 1000) break;
  }
  for (let index = 0; index < paths.length; index += DEFAULT_PAGE) {
    unwrap(await client.storage.from(BUCKET).remove(paths.slice(index, index + DEFAULT_PAGE)), "Could not remove receipts.");
  }
}

function unwrap<T>(result: QueryResult<T>, fallback: string): T {
  if (result.error) throw new Error(result.error.message || fallback);
  return result.data;
}

function unwrapMissing<T>(result: QueryResult<T>, fallback: string): void {
  if (result.error && /not found/i.test(result.error.message)) return;
  unwrap(result, fallback);
}

function rows<T>(result: QueryResult<unknown[] | null>, fallback: string): T[] {
  return (unwrap(result, fallback) ?? []) as T[];
}

function asRow(value: object): Record<string, unknown> {
  return value as Record<string, unknown>;
}

async function selectAll<T>(client: TillSupabase, table: string, columns: string, orderColumn: string, pageSize: number, fallback: string): Promise<T[]> {
  const collected: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const page = rows<T>(await client.from(table).select(columns).order(orderColumn).range(from, from + pageSize - 1), fallback);
    collected.push(...page);
    if (page.length < pageSize) return collected;
  }
}

function sameInstant(left: string, right: string): boolean {
  const a = Date.parse(left);
  const b = Date.parse(right);
  return !Number.isNaN(a) && a === b;
}

import type { SupabaseClient } from "@supabase/supabase-js";

import { decodeBase64, encodeBase64 } from "@/data/base64";
import type { CloudBook } from "@/data/sync/cloud";
import type { TipEntry } from "@/data/types";
import { entryFromRow, entryToRow, receiptPath, receiptToRow, shiftFromRow, shiftToRow, type EntryRow, type ReceiptRow, type ShiftRow } from "@/data/supabase/rows";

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

type TillQuery = {
  select(columns?: string): Promise<QueryResult<unknown[] | null>>;
  upsert(row: Record<string, unknown> | Record<string, unknown>[], options?: { onConflict?: string }): Promise<QueryResult<unknown>>;
  update(row: Record<string, unknown>): TillFilter;
  delete(): TillFilter;
};

export function createSupabaseBook(client: TillSupabase, userId: string): CloudBook {
  return {
    async fetchAll() {
      const shifts = rows<ShiftRow>(await client.from("shifts").select("*"), "Could not load shifts.");
      const entries = rows<EntryRow>(await client.from("tip_entries").select("*"), "Could not load checks.");
      const receipts = rows<Pick<ReceiptRow, "entry_id" | "storage_path">>(
        await client.from("receipts").select("entry_id, storage_path"),
        "Could not load receipts.",
      );
      const photos = new Map<string, string>();
      for (const receipt of receipts) {
        const downloaded = unwrap(await client.storage.from(BUCKET).download(receipt.storage_path), "Could not download a receipt.");
        if (!downloaded) throw new Error("Could not download a receipt.");
        const bytes = new Uint8Array(await downloaded.arrayBuffer());
        photos.set(receipt.entry_id, encodeBase64(bytes));
      }
      return {
        shifts: shifts.map(shiftFromRow),
        entries: entries.map((row) => entryFromRow(row, photos.get(row.id) ?? null)),
      };
    },
    async upsertShift(shift) {
      unwrap(await client.from("shifts").upsert(asRow(shiftToRow(shift, userId)), { onConflict: "id" }), "Could not save that shift.");
    },
    async deleteShift(id) {
      const now = new Date().toISOString();
      unwrap(
        await client.from("tip_entries").update({ shift_id: null, updated_at: now }).eq("shift_id", id),
        "Could not detach checks from that shift.",
      );
      unwrap(await client.from("shifts").delete().eq("id", id), "Could not delete that shift.");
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
      const currentShifts = rows<{ id: string }>(await client.from("shifts").select("id"), "Could not load shifts.");
      const currentEntries = rows<{ id: string }>(await client.from("tip_entries").select("id"), "Could not load checks.");
      const nextShifts = new Set(snapshot.shifts.map((shift) => shift.id));
      const nextEntries = new Set(snapshot.entries.map((entry) => entry.id));
      for (const entry of currentEntries) {
        if (!nextEntries.has(entry.id)) await this.deleteEntry(entry.id);
      }
      for (const shift of currentShifts) {
        if (!nextShifts.has(shift.id)) await this.deleteShift(shift.id);
      }
      for (const shift of snapshot.shifts) await this.upsertShift(shift);
      for (const entry of snapshot.entries) await this.upsertEntry(entry);
    },
    async clearAll() {
      await removeFolder(client, userId);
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
  if (paths.length === 0) return;
  unwrap(await client.storage.from(BUCKET).remove(paths), "Could not remove receipts.");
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

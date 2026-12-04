import type { SupabaseClient } from "@supabase/supabase-js";

import { decodeBase64, encodeBase64 } from "@/data/base64";
import type { CloudBook } from "@/data/sync/cloud";
import type { CategorySale, DayPool, Preferences, TipEntry, TipOutLine, TipOutRule } from "@/data/types";
import {
  categoryFromRow,
  categoryToRow,
  entryFromRow,
  entryToRow,
  poolFromRow,
  poolToRow,
  preferencesFromRow,
  preferencesToRow,
  receiptPath,
  receiptToRow,
  ruleFromRow,
  ruleToRow,
  shiftFromRow,
  shiftToRow,
  tipOutFromRow,
  tipOutToRow,
  type CategorySaleRow,
  type DayPoolRow,
  type EntryRow,
  type PreferencesRow,
  type ReceiptRow,
  type ShiftRow,
  type TipOutRow,
  type TipOutRuleRow,
} from "@/data/supabase/rows";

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
      const categories = await selectAll<CategorySaleRow>(client, "shift_category_sales", "*", "id", pageSize, "Could not load category sales.");
      const tipOuts = await selectAll<TipOutRow>(client, "shift_tip_outs", "*", "id", pageSize, "Could not load tip-outs.");
      const rules = await selectAll<TipOutRuleRow>(client, "tip_out_rules", "*", "id", pageSize, "Could not load tip-out rules.");
      const pools = await selectAll<DayPoolRow>(client, "day_pools", "*", "id", pageSize, "Could not load pooled days.");
      const preferences = await selectAll<PreferencesRow>(client, "preferences", "*", "user_id", pageSize, "Could not load preferences.");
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
      const categoriesByShift = groupBy(categories.map(categoryFromRow), (row) => row.shiftId);
      const tipOutsByShift = groupBy(tipOuts.map(tipOutFromRow), (row) => row.shiftId);
      const preference = preferences[0] ? preferencesFromRow(preferences[0]) : null;
      return {
        shifts: shifts.map((row) => shiftFromRow(row, stripShift(categoriesByShift.get(row.id)), stripShift(tipOutsByShift.get(row.id)))),
        entries: entries.map((row) => entryFromRow(row, photos.get(row.id) ?? null)),
        tipOutRules: rules.map(ruleFromRow),
        dayPools: pools.map(poolFromRow),
        preferences: preference,
      };
    },
    async upsertShift(shift) {
      unwrap(await client.from("shifts").upsert(asRow(shiftToRow(shift, userId)), { onConflict: "id" }), "Could not save that shift.");
      await replaceShiftChildren(client, shift, userId);
    },
    async deleteShift(id) {
      const now = new Date().toISOString();
      unwrap(
        await client.from("tip_entries").update({ shift_id: null, updated_at: now }).eq("shift_id", id),
        "Could not detach checks from that shift.",
      );
      await deleteShiftChildren(client, id);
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
      const currentShifts = await selectAll<{ id: string }>(client, "shifts", "id", "id", pageSize, "Could not load shifts.");
      const currentEntries = await selectAll<{ id: string }>(client, "tip_entries", "id", "id", pageSize, "Could not load checks.");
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
      await replaceRules(client, userId, snapshot.tipOutRules ?? []);
      await replacePools(client, userId, snapshot.dayPools ?? []);
      await replacePreferences(client, userId, snapshot.preferences ?? null);
    },
    async clearAll() {
      await removeFolder(client, userId);
      unwrap(await client.from("tip_entries").delete().eq("user_id", userId), "Could not clear checks.");
      unwrap(await client.from("shift_tip_outs").delete().eq("user_id", userId), "Could not clear tip-outs.");
      unwrap(await client.from("shift_category_sales").delete().eq("user_id", userId), "Could not clear category sales.");
      unwrap(await client.from("shifts").delete().eq("user_id", userId), "Could not clear shifts.");
      unwrap(await client.from("tip_out_rules").delete().eq("user_id", userId), "Could not clear tip-out rules.");
      unwrap(await client.from("day_pools").delete().eq("user_id", userId), "Could not clear pooled days.");
      unwrap(await client.from("preferences").delete().eq("user_id", userId), "Could not clear preferences.");
    },
    async replaceRules(rules) {
      await replaceRules(client, userId, rules);
    },
    async upsertDayPool(pool) {
      const current = await selectAll<DayPoolRow>(client, "day_pools", "*", "id", pageSize, "Could not load pooled days.");
      for (const row of current) {
        if (asDateOnly(row.date) === pool.date && row.id !== pool.id) {
          unwrap(await client.from("day_pools").delete().eq("id", row.id), "Could not replace that pooled day.");
        }
      }
      unwrap(await client.from("day_pools").upsert(asRow(poolToRow(pool, userId)), { onConflict: "id" }), "Could not save that pooled day.");
    },
    async upsertPreferences(preferences) {
      unwrap(
        await client.from("preferences").upsert(asRow(preferencesToRow(preferences, userId)), { onConflict: "user_id" }),
        "Could not save preferences.",
      );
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

function asDateOnly(value: string): string {
  return value.slice(0, 10);
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = grouped.get(id) ?? [];
    list.push(row);
    grouped.set(id, list);
  }
  return grouped;
}

function stripShift<T extends { shiftId: string }>(rows: T[] | undefined): Omit<T, "shiftId">[] {
  return (rows ?? []).map((row) => {
    const { shiftId: _shiftId, ...rest } = row;
    return rest;
  });
}

async function deleteShiftChildren(client: TillSupabase, shiftId: string): Promise<void> {
  unwrap(await client.from("shift_tip_outs").delete().eq("shift_id", shiftId), "Could not clear tip-outs.");
  unwrap(await client.from("shift_category_sales").delete().eq("shift_id", shiftId), "Could not clear category sales.");
}

async function replaceShiftChildren(client: TillSupabase, shift: { id: string; updatedAt: string; categorySales?: CategorySale[]; tipOuts?: TipOutLine[] }, userId: string): Promise<void> {
  await deleteShiftChildren(client, shift.id);
  const stamp = shift.updatedAt;
  for (const sale of shift.categorySales ?? []) {
    unwrap(
      await client.from("shift_category_sales").upsert(asRow(categoryToRow(sale, shift.id, userId, stamp)), { onConflict: "id" }),
      "Could not save category sales.",
    );
  }
  for (const line of shift.tipOuts ?? []) {
    unwrap(
      await client.from("shift_tip_outs").upsert(asRow(tipOutToRow(line, shift.id, userId, stamp)), { onConflict: "id" }),
      "Could not save tip-outs.",
    );
  }
}

async function replaceRules(client: TillSupabase, userId: string, rules: TipOutRule[]): Promise<void> {
  const current = await selectAll<{ id: string }>(client, "tip_out_rules", "id", "id", DEFAULT_PAGE, "Could not load tip-out rules.");
  const next = new Set(rules.map((rule) => rule.id));
  for (const rule of current) {
    if (!next.has(rule.id)) unwrap(await client.from("tip_out_rules").delete().eq("id", rule.id), "Could not remove a tip-out rule.");
  }
  for (const rule of rules) {
    unwrap(await client.from("tip_out_rules").upsert(asRow(ruleToRow(rule, userId)), { onConflict: "id" }), "Could not save tip-out rules.");
  }
}

async function replacePools(client: TillSupabase, userId: string, pools: DayPool[]): Promise<void> {
  const current = await selectAll<DayPoolRow>(client, "day_pools", "*", "id", DEFAULT_PAGE, "Could not load pooled days.");
  const next = new Set(pools.map((pool) => pool.id));
  for (const pool of current) {
    if (!next.has(pool.id)) unwrap(await client.from("day_pools").delete().eq("id", pool.id), "Could not remove a pooled day.");
  }
  for (const pool of pools) {
    unwrap(await client.from("day_pools").upsert(asRow(poolToRow(pool, userId)), { onConflict: "id" }), "Could not save a pooled day.");
  }
}

async function replacePreferences(client: TillSupabase, userId: string, preferences: Preferences | null): Promise<void> {
  if (!preferences?.updatedAt) {
    unwrap(await client.from("preferences").delete().eq("user_id", userId), "Could not clear preferences.");
    return;
  }
  unwrap(
    await client.from("preferences").upsert(asRow(preferencesToRow(preferences, userId)), { onConflict: "user_id" }),
    "Could not save preferences.",
  );
}

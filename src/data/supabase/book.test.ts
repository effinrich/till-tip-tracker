import { describe, expect, it } from "vitest";

import { encodeBase64 } from "@/data/base64";
import type { QueryResult, TillSupabase } from "@/data/supabase/book";
import { createSupabaseBook } from "@/data/supabase/book";
import { receiptPath } from "@/data/supabase/rows";
import type { Shift, TipEntry } from "@/data/types";

type Row = Record<string, unknown>;

function query(rows: Map<string, Row>, primaryKey: string, onDelete?: (id: string) => void) {
  return {
    select() {
      let orderColumn = primaryKey;
      const run = (from = 0, to = Number.POSITIVE_INFINITY) => {
        const sorted = [...rows.values()].sort((left, right) => String(left[orderColumn]).localeCompare(String(right[orderColumn])));
        return { data: sorted.slice(from, Number.isFinite(to) ? to + 1 : undefined), error: null as QueryResult<Row[]>["error"] };
      };
      const page = {
        order(column: string) {
          orderColumn = column;
          return page;
        },
        range(from: number, to: number) {
          return Promise.resolve(run(from, to));
        },
        then<TResult1 = QueryResult<Row[]>, TResult2 = never>(
          onfulfilled?: ((value: QueryResult<Row[]>) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve(run()).then(onfulfilled, onrejected);
        },
      };
      return page;
    },
    upsert(payload: Row, options?: { onConflict?: string }): Promise<QueryResult<null>> {
      const conflict = (options?.onConflict ?? primaryKey).split(",").map((column) => column.trim());
      let matchedKey: string | null = null;
      for (const [key, row] of rows) {
        if (conflict.every((column) => row[column] === payload[column])) {
          matchedKey = key;
          break;
        }
      }
      if (matchedKey != null) {
        const previous = rows.get(matchedKey);
        rows.delete(matchedKey);
        rows.set(String(payload[primaryKey] ?? matchedKey), { ...previous, ...payload });
        return Promise.resolve({ data: null, error: null });
      }
      rows.set(String(payload[primaryKey]), { ...payload });
      return Promise.resolve({ data: null, error: null });
    },
    update(payload: Row) {
      return {
        eq(column: string, value: string): Promise<QueryResult<null>> {
          for (const [id, row] of rows) {
            if (row[column] === value) rows.set(id, { ...row, ...payload });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
    delete() {
      return {
        eq(column: string, value: string): Promise<QueryResult<null>> {
          const removed: string[] = [];
          for (const [id, row] of rows) {
            if (row[column] === value) {
              rows.delete(id);
              removed.push(String(row[primaryKey] ?? id));
            }
          }
          if (onDelete) {
            for (const id of removed) onDelete(id);
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
  };
}

function fakeClient() {
  const tables: Record<string, Map<string, Row>> = {
    shifts: new Map(),
    tip_entries: new Map(),
    tip_outs: new Map(),
    service_days: new Map(),
    receipts: new Map(),
  };
  const keys: Record<string, string> = { shifts: "id", tip_entries: "id", tip_outs: "id", service_days: "id", receipts: "entry_id" };
  const files = new Map<string, Uint8Array>();
  const removals: string[][] = [];
  let downloads = 0;
  const client: TillSupabase = {
    from(table: string) {
      const rows = tables[table];
      const key = keys[table];
      if (!rows || !key) throw new Error(`Unknown table ${table}`);
      const onDelete = table === "tip_entries" ? (id: string) => tables.receipts.delete(id) : undefined;
      return query(rows, key, onDelete);
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      if (fn !== "till_save_shift") return { data: null, error: { message: `Unknown function ${fn}` } };
      const shift = args.p_shift as Row;
      const tipOuts = Array.isArray(args.p_tip_outs) ? (args.p_tip_outs as Row[]) : [];
      const shiftId = String(shift.id);
      tables.shifts.set(shiftId, { ...tables.shifts.get(shiftId), ...shift });
      for (const [id, row] of [...tables.tip_outs]) {
        if (row.shift_id === shiftId) tables.tip_outs.delete(id);
      }
      for (const tipOut of tipOuts) tables.tip_outs.set(String(tipOut.id), { ...tipOut });
      return { data: null, error: null };
    },
    storage: {
      from() {
        return {
          async upload(path: string, body: Uint8Array) {
            files.set(path, body);
            return { data: { path }, error: null };
          },
          async download(path: string) {
            downloads += 1;
            const bytes = files.get(path);
            if (!bytes) return { data: null, error: { message: "Object not found" } };
            const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
            return { data: new Blob([copy]), error: null };
          },
          async remove(paths: string[]) {
            removals.push(paths);
            for (const path of paths) files.delete(path);
            return { data: [], error: null };
          },
          async list(folder: string, options?: { limit?: number; offset?: number }) {
            const names = [...files.keys()]
              .filter((path) => path.startsWith(`${folder}/`))
              .map((path) => ({ name: path.slice(folder.length + 1) }));
            const offset = options?.offset ?? 0;
            const limit = options?.limit ?? names.length;
            return { data: names.slice(offset, offset + limit), error: null };
          },
        };
      },
    },
  };
  return { client, tables, files, removals, downloads: () => downloads };
}

const shift: Shift = {
  id: "shift-1",
  date: "2026-12-03",
  startMinutes: 960,
  endMinutes: 1380,
  role: "server",
  venue: "The Copper Tap",
  notes: "",
  tipOuts: [
    { role: "bartender", amountCents: 2000 },
    { role: "host", amountCents: 800 },
  ],
  createdAt: "2026-12-03T16:00:00.000Z",
  updatedAt: "2026-12-03T16:00:00.000Z",
};

function check(receiptBase64: string | null): TipEntry {
  return {
    id: "entry-1",
    shiftId: "shift-1",
    occurredAt: "2026-12-03T20:00:00.000Z",
    salesCents: 3900,
    cashTipCents: 0,
    cardTipCents: 800,
    notes: "Table 14",
    ocrText: "SUBTOTAL 39.00",
    receiptBase64,
    createdAt: "2026-12-03T20:00:00.000Z",
    updatedAt: "2026-12-03T20:00:00.000Z",
  };
}

describe("supabase book", () => {
  it("writes the Clerk user id and round-trips a private receipt", async () => {
    const { client, tables, files } = fakeClient();
    const book = createSupabaseBook(client, "user_2abc");
    const photo = encodeBase64(new Uint8Array([1, 2, 3, 4, 5]));
    await book.upsertShift(shift);
    await book.upsertEntry(check(photo));

    expect(tables.shifts.get("shift-1")?.user_id).toBe("user_2abc");
    expect(tables.tip_entries.get("entry-1")?.user_id).toBe("user_2abc");
    expect(files.has(receiptPath("user_2abc", "entry-1"))).toBe(true);
    expect(tables.receipts.get("entry-1")?.storage_path).toBe("user_2abc/entry-1.jpg");

    const loaded = await book.fetchAll();
    expect(loaded.entries[0]?.receiptBase64).toBe(photo);
    expect(loaded.shifts[0]?.venue).toBe("The Copper Tap");
    expect(loaded.shifts[0]?.tipOuts).toEqual([
      { role: "bartender", amountCents: 2000 },
      { role: "host", amountCents: 800 },
    ]);
    expect(tables.tip_outs.get("shift-1:bartender")?.user_id).toBe("user_2abc");

    await book.upsertDay({
      id: "user_2abc:2026-12-03",
      date: "2026-12-03",
      pooled: true,
      pooledShareCents: 6400,
      createdAt: "2026-12-03T16:00:00.000Z",
      updatedAt: "2026-12-03T16:00:00.000Z",
    });
    const withDay = await book.fetchAll(loaded);
    expect(withDay.days[0]?.pooled).toBe(true);
    expect(withDay.days[0]?.pooledShareCents).toBe(6400);

    await book.upsertDay({
      id: "replacement-day",
      date: "2026-12-03",
      pooled: true,
      pooledShareCents: 3200,
      createdAt: "2026-12-03T16:00:00.000Z",
      updatedAt: "2026-12-03T18:00:00.000Z",
    });
    const replaced = await book.fetchAll(withDay);
    expect(replaced.days).toHaveLength(1);
    expect(replaced.days[0]?.id).toBe("replacement-day");
    expect(replaced.days[0]?.pooledShareCents).toBe(3200);
  });

  it("removes the photo when the check is saved without one, and clears the account", async () => {
    const { client, files, tables } = fakeClient();
    const book = createSupabaseBook(client, "user_2abc");
    await book.upsertShift(shift);
    await book.upsertEntry(check(encodeBase64(new Uint8Array([9]))));
    await book.upsertEntry(check(null));
    expect(files.size).toBe(0);
    expect(tables.receipts.size).toBe(0);

    await book.upsertEntry(check(encodeBase64(new Uint8Array([9]))));
    await book.clearAll();
    expect(await book.fetchAll()).toEqual({ shifts: [], entries: [], days: [] });
    expect(files.size).toBe(0);
  });

  it("pages past the first thousand rows and skips an unchanged receipt", async () => {
    const { client, downloads } = fakeClient();
    const book = createSupabaseBook(client, "user_2abc", 2);
    for (const id of ["a", "b", "c"]) {
      await book.upsertShift({ ...shift, id });
    }
    const photo = encodeBase64(new Uint8Array([4]));
    await book.upsertEntry(check(photo));
    const first = await book.fetchAll();
    expect(first.shifts).toHaveLength(3);
    expect(downloads()).toBe(1);
    const second = await book.fetchAll(first);
    expect(second.entries[0]?.receiptBase64).toBe(photo);
    expect(downloads()).toBe(1);
  });

  it("removes receipt files in batches of 1000", async () => {
    const { client, files, removals } = fakeClient();
    const book = createSupabaseBook(client, "user_2abc");
    for (let index = 0; index < 1001; index += 1) {
      files.set(`user_2abc/photo-${index}.jpg`, new Uint8Array([1]));
    }
    await book.clearAll();
    expect(removals.map((batch) => batch.length)).toEqual([1000, 1]);
    expect(files.size).toBe(0);
  });
});

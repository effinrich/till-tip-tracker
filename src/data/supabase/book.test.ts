import { describe, expect, it } from "vitest";

import { encodeBase64 } from "@/data/base64";
import type { QueryResult, TillSupabase } from "@/data/supabase/book";
import { createSupabaseBook } from "@/data/supabase/book";
import { receiptPath } from "@/data/supabase/rows";
import type { Shift, TipEntry } from "@/data/types";

type Row = Record<string, unknown>;

function query(rows: Map<string, Row>, primaryKey: string, onDelete?: (id: string) => void) {
  return {
    select(): Promise<QueryResult<Row[]>> {
      return Promise.resolve({ data: [...rows.values()], error: null });
    },
    upsert(payload: Row): Promise<QueryResult<null>> {
      const id = String(payload[primaryKey]);
      rows.set(id, { ...rows.get(id), ...payload });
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
    receipts: new Map(),
  };
  const keys: Record<string, string> = { shifts: "id", tip_entries: "id", receipts: "entry_id" };
  const files = new Map<string, Uint8Array>();
  const client: TillSupabase = {
    from(table: string) {
      const rows = tables[table];
      const key = keys[table];
      if (!rows || !key) throw new Error(`Unknown table ${table}`);
      const onDelete = table === "tip_entries" ? (id: string) => tables.receipts.delete(id) : undefined;
      return query(rows, key, onDelete);
    },
    storage: {
      from() {
        return {
          async upload(path: string, body: Uint8Array) {
            files.set(path, body);
            return { data: { path }, error: null };
          },
          async download(path: string) {
            const bytes = files.get(path);
            if (!bytes) return { data: null, error: { message: "Object not found" } };
            const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
            return { data: new Blob([copy]), error: null };
          },
          async remove(paths: string[]) {
            for (const path of paths) files.delete(path);
            return { data: [], error: null };
          },
          async list(folder: string) {
            const names = [...files.keys()]
              .filter((path) => path.startsWith(`${folder}/`))
              .map((path) => ({ name: path.slice(folder.length + 1) }));
            return { data: names, error: null };
          },
        };
      },
    },
  };
  return { client, tables, files };
}

const shift: Shift = {
  id: "shift-1",
  date: "2026-12-03",
  startMinutes: 960,
  endMinutes: 1380,
  role: "server",
  venue: "The Copper Tap",
  notes: "",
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
    expect(await book.fetchAll()).toEqual({ shifts: [], entries: [] });
    expect(files.size).toBe(0);
  });
});

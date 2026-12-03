import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../../supabase/migrations/20261203120000_till_book.sql", import.meta.url), "utf8");
const body = sql.replace(/--.*$/gm, "");

describe("till book migration", () => {
  it("scopes every table and the receipt bucket to the Clerk subject", () => {
    expect(sql).toContain("auth.jwt() ->> 'sub'");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("force row level security");
    expect(sql).toContain("create table public.shifts");
    expect(sql).toContain("create table public.tip_entries");
    expect(sql).toContain("create table public.receipts");
    expect(sql).toContain("bucket_id = 'receipts'");
    expect(sql).toContain("(storage.foldername(name))[1]");
    expect(body).not.toContain("auth.uid()");
    expect(body).not.toMatch(/template\s*:/);
  });
});

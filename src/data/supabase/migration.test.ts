import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../../supabase/migrations/20261203120000_till_book.sql", import.meta.url), "utf8");
const tipOutSql = readFileSync(new URL("../../../supabase/migrations/20261204120000_tip_outs_and_pooled_days.sql", import.meta.url), "utf8");
const body = sql.replace(/--.*$/gm, "");
const tipOutBody = tipOutSql.replace(/--.*$/gm, "");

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

  it("adds tip-outs and pooled days under the same Clerk subject", () => {
    expect(tipOutSql).toContain("auth.jwt() ->> 'sub'");
    expect(tipOutSql).toContain("create table public.tip_outs");
    expect(tipOutSql).toContain("create table public.service_days");
    expect(tipOutSql).toContain("enable row level security");
    expect(tipOutSql).toContain("force row level security");
    expect(tipOutBody).not.toContain("auth.uid()");
    expect(tipOutSql).toContain("'bartender'");
    expect(tipOutSql).toContain("'host'");
    expect(tipOutSql).toContain("'busser'");
    expect(tipOutSql).toContain("'support'");
    expect(tipOutSql).toContain("till_save_shift");
    expect(tipOutBody).toContain("for update");
  });
});

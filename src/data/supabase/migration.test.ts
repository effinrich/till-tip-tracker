import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../../supabase/migrations/20261203120000_till_book.sql", import.meta.url), "utf8");
const tipOutSql = readFileSync(new URL("../../../supabase/migrations/20261204203000_tip_outs_pools_week.sql", import.meta.url), "utf8");
const atomicSql = readFileSync(new URL("../../../supabase/migrations/20261204220000_atomic_shift_and_rules.sql", import.meta.url), "utf8");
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

  it("scopes tip-outs, category sales, pooled days, and preferences to the Clerk subject", () => {
    expect(tipOutSql).toContain("auth.jwt() ->> 'sub'");
    expect(tipOutSql).toContain("create table public.shift_category_sales");
    expect(tipOutSql).toContain("create table public.shift_tip_outs");
    expect(tipOutSql).toContain("create table public.tip_out_rules");
    expect(tipOutSql).toContain("create table public.day_pools");
    expect(tipOutSql).toContain("create table public.preferences");
    expect(tipOutSql).toContain("enable row level security");
    expect(tipOutSql).toContain("force row level security");
    expect(tipOutSql).toContain("add column net_sales_cents");
    expect(tipOutBody).not.toContain("auth.uid()");
  });

  it("saves a shift and replaces tip-out rules inside the database", () => {
    expect(atomicSql).toContain("create or replace function public.till_save_shift");
    expect(atomicSql).toContain("create or replace function public.till_replace_tip_out_rules");
    expect(atomicSql).toContain("pg_advisory_xact_lock");
    expect(atomicSql).toContain("auth.jwt() ->> 'sub'");
    expect(atomicSql.replace(/--.*$/gm, "")).not.toContain("auth.uid()");
  });
});

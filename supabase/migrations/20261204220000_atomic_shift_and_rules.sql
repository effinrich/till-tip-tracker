-- Save a shift with its category sales and tip-outs in one transaction,
-- and replace a user's tip-out rules in one transaction.
-- Run this after 20261204203000_tip_outs_pools_week.sql.
-- Auth stays the Clerk subject in auth.jwt() ->> 'sub'.

create or replace function public.till_save_shift(shift jsonb, category_sales jsonb, tip_outs jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid text := (select auth.jwt() ->> 'sub');
  sid text := shift->>'id';
begin
  if uid is null or uid = '' then
    raise exception 'not authenticated';
  end if;
  if sid is null or sid = '' then
    raise exception 'shift id is required';
  end if;
  if coalesce(shift->>'user_id', '') <> uid then
    raise exception 'user mismatch';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid || ':shift:' || sid, 0));

  insert into public.shifts (
    id, user_id, date, start_minutes, end_minutes, role, venue, notes,
    net_sales_cents, gross_sales_cents, created_at, updated_at
  ) values (
    sid,
    uid,
    (shift->>'date')::date,
    (shift->>'start_minutes')::integer,
    (shift->>'end_minutes')::integer,
    shift->>'role',
    coalesce(shift->>'venue', ''),
    coalesce(shift->>'notes', ''),
    (shift->>'net_sales_cents')::integer,
    (shift->>'gross_sales_cents')::integer,
    (shift->>'created_at')::timestamptz,
    (shift->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    date = excluded.date,
    start_minutes = excluded.start_minutes,
    end_minutes = excluded.end_minutes,
    role = excluded.role,
    venue = excluded.venue,
    notes = excluded.notes,
    net_sales_cents = excluded.net_sales_cents,
    gross_sales_cents = excluded.gross_sales_cents,
    updated_at = excluded.updated_at
  where public.shifts.user_id = uid;

  if not exists (select 1 from public.shifts where id = sid and user_id = uid) then
    raise exception 'shift does not belong to this user';
  end if;

  delete from public.shift_category_sales where shift_id = sid and user_id = uid;
  delete from public.shift_tip_outs where shift_id = sid and user_id = uid;

  insert into public.shift_category_sales (
    id, user_id, shift_id, category, quantity, sales_cents, sort_order, created_at, updated_at
  )
  select
    item->>'id',
    uid,
    sid,
    item->>'category',
    (item->>'quantity')::integer,
    (item->>'sales_cents')::integer,
    coalesce((item->>'sort_order')::integer, 0),
    coalesce((item->>'created_at')::timestamptz, (shift->>'updated_at')::timestamptz),
    coalesce((item->>'updated_at')::timestamptz, (shift->>'updated_at')::timestamptz)
  from jsonb_array_elements(coalesce(category_sales, '[]'::jsonb)) as item;

  insert into public.shift_tip_outs (
    id, user_id, shift_id, role, label, kind, percent_bps, categories,
    basis_cents, amount_cents, sort_order, created_at, updated_at
  )
  select
    item->>'id',
    uid,
    sid,
    item->>'role',
    item->>'label',
    item->>'kind',
    coalesce((item->>'percent_bps')::integer, 0),
    coalesce(item->>'categories', '[]'),
    coalesce((item->>'basis_cents')::integer, 0),
    coalesce((item->>'amount_cents')::integer, 0),
    coalesce((item->>'sort_order')::integer, 0),
    coalesce((item->>'created_at')::timestamptz, (shift->>'updated_at')::timestamptz),
    coalesce((item->>'updated_at')::timestamptz, (shift->>'updated_at')::timestamptz)
  from jsonb_array_elements(coalesce(tip_outs, '[]'::jsonb)) as item;
end;
$$;

create or replace function public.till_replace_tip_out_rules(rules jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid text := (select auth.jwt() ->> 'sub');
begin
  if uid is null or uid = '' then
    raise exception 'not authenticated';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid || ':rules', 0));

  delete from public.tip_out_rules where user_id = uid;

  insert into public.tip_out_rules (
    id, user_id, role, label, kind, percent_bps, categories, flat_cents, sort_order, created_at, updated_at
  )
  select
    item->>'id',
    uid,
    item->>'role',
    item->>'label',
    item->>'kind',
    coalesce((item->>'percent_bps')::integer, 0),
    coalesce(item->>'categories', '[]'),
    coalesce((item->>'flat_cents')::integer, 0),
    coalesce((item->>'sort_order')::integer, 0),
    (item->>'created_at')::timestamptz,
    (item->>'updated_at')::timestamptz
  from jsonb_array_elements(coalesce(rules, '[]'::jsonb)) as item
  where coalesce(item->>'user_id', uid) = uid;
end;
$$;

revoke all on function public.till_save_shift(jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.till_replace_tip_out_rules(jsonb) from public, anon;
grant execute on function public.till_save_shift(jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.till_replace_tip_out_rules(jsonb) to authenticated;

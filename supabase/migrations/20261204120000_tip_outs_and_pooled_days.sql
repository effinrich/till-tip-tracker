-- Tip-outs and pooled service days.
--
-- Run this once in the Supabase SQL editor after 20261203120000_till_book.sql.
-- Auth stays Clerk's native Supabase integration. user_id is auth.jwt() ->> 'sub'.
-- Do not use auth.uid().

create table public.tip_outs (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  shift_id text not null references public.shifts (id) on delete cascade,
  role text not null,
  amount_cents integer not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint tip_outs_user_present check (user_id <> ''),
  constraint tip_outs_role_check check (role in ('bartender', 'host', 'busser', 'support')),
  constraint tip_outs_amount_check check (amount_cents > 0 and amount_cents <= 10000000),
  constraint tip_outs_shift_role unique (shift_id, role)
);

create table public.service_days (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  date date not null,
  pooled boolean not null default false,
  pooled_share_cents integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint service_days_user_present check (user_id <> ''),
  constraint service_days_share_check check (pooled_share_cents >= 0 and pooled_share_cents <= 10000000),
  constraint service_days_user_date unique (user_id, date)
);

create index tip_outs_user_shift_idx on public.tip_outs (user_id, shift_id);
create index service_days_user_date_idx on public.service_days (user_id, date desc);

alter table public.tip_outs enable row level security;
alter table public.service_days enable row level security;

alter table public.tip_outs force row level security;
alter table public.service_days force row level security;

revoke all on table public.tip_outs from anon, public;
revoke all on table public.service_days from anon, public;

grant select, insert, update, delete on table public.tip_outs to authenticated;
grant select, insert, update, delete on table public.service_days to authenticated;

create policy tip_outs_select_own
on public.tip_outs
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_outs_insert_own
on public.tip_outs
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_outs_update_own
on public.tip_outs
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_outs_delete_own
on public.tip_outs
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy service_days_select_own
on public.service_days
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy service_days_insert_own
on public.service_days
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy service_days_update_own
on public.service_days
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy service_days_delete_own
on public.service_days
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

-- Extend the owner check so a tip-out can only point at the same user's shift.
-- service_days has no parent row; the user_id immutability check above covers it.
create or replace function public.till_same_owner()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change';
  end if;

  if tg_table_name = 'tip_entries' then
    if new.shift_id is not null then
      if not exists (
        select 1 from public.shifts
        where id = new.shift_id and user_id = new.user_id
      ) then
        raise exception 'shift does not belong to this user';
      end if;
    end if;
  elsif tg_table_name = 'receipts' then
    if not exists (
      select 1 from public.tip_entries
      where id = new.entry_id and user_id = new.user_id
    ) then
      raise exception 'receipt does not belong to this user';
    end if;
  elsif tg_table_name = 'tip_outs' then
    if not exists (
      select 1 from public.shifts
      where id = new.shift_id and user_id = new.user_id
    ) then
      raise exception 'shift does not belong to this user';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.till_same_owner() from public, anon;
grant execute on function public.till_same_owner() to authenticated;

create trigger tip_outs_owner
before insert or update on public.tip_outs
for each row execute function public.till_same_owner();

create trigger service_days_owner
before insert or update on public.service_days
for each row execute function public.till_same_owner();

-- One transaction: upsert the shift, lock that row, then replace its tip-outs.
-- A second save of the same shift waits on the row lock, so the two lists cannot mix.
create or replace function public.till_save_shift(p_shift jsonb, p_tip_outs jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user text := auth.jwt() ->> 'sub';
  v_id text := p_shift->>'id';
begin
  if v_user is null or v_user = '' then
    raise exception 'not authenticated';
  end if;
  if p_shift->>'user_id' is distinct from v_user then
    raise exception 'user_id mismatch';
  end if;
  if v_id is null or v_id = '' then
    raise exception 'shift id is required';
  end if;

  insert into public.shifts (
    id, user_id, date, start_minutes, end_minutes, role, venue, notes, created_at, updated_at
  ) values (
    v_id,
    v_user,
    (p_shift->>'date')::date,
    (p_shift->>'start_minutes')::integer,
    nullif(p_shift->>'end_minutes', '')::integer,
    p_shift->>'role',
    coalesce(p_shift->>'venue', ''),
    coalesce(p_shift->>'notes', ''),
    (p_shift->>'created_at')::timestamptz,
    (p_shift->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    date = excluded.date,
    start_minutes = excluded.start_minutes,
    end_minutes = excluded.end_minutes,
    role = excluded.role,
    venue = excluded.venue,
    notes = excluded.notes,
    updated_at = excluded.updated_at
  where shifts.user_id = v_user;

  perform 1
  from public.shifts
  where id = v_id and user_id = v_user
  for update;

  if not found then
    raise exception 'shift does not belong to this user';
  end if;

  delete from public.tip_outs
  where shift_id = v_id and user_id = v_user;

  insert into public.tip_outs (id, user_id, shift_id, role, amount_cents, created_at, updated_at)
  select
    t.id,
    v_user,
    v_id,
    t.role,
    t.amount_cents,
    t.created_at,
    t.updated_at
  from jsonb_to_recordset(coalesce(p_tip_outs, '[]'::jsonb)) as t(
    id text,
    role text,
    amount_cents integer,
    created_at timestamptz,
    updated_at timestamptz
  );
end;
$$;

revoke all on function public.till_save_shift(jsonb, jsonb) from public, anon;
grant execute on function public.till_save_shift(jsonb, jsonb) to authenticated;

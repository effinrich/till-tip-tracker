-- Tip-outs, category sales, pooled days, and the week-start preference.
--
-- Apply this file once in the Supabase SQL Editor. It does not edit the
-- original till book migration. Auth stays the Clerk subject in
-- auth.jwt() ->> 'sub'.

alter table public.shifts
  add column net_sales_cents integer,
  add column gross_sales_cents integer;

alter table public.shifts
  add constraint shifts_net_sales_check check (
    net_sales_cents is null or (net_sales_cents >= 0 and net_sales_cents <= 100000000)
  ),
  add constraint shifts_gross_sales_check check (
    gross_sales_cents is null or (gross_sales_cents >= 0 and gross_sales_cents <= 100000000)
  );

create table public.shift_category_sales (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  shift_id text not null references public.shifts (id) on delete cascade,
  category text not null,
  quantity integer,
  sales_cents integer not null,
  sort_order integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint shift_category_sales_user_present check (user_id <> ''),
  constraint shift_category_sales_category_length check (char_length(category) between 1 and 80),
  constraint shift_category_sales_money_check check (sales_cents >= 0 and sales_cents <= 100000000),
  constraint shift_category_sales_quantity_check check (quantity is null or quantity >= 0),
  constraint shift_category_sales_shift_category unique (shift_id, category)
);

create table public.shift_tip_outs (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  shift_id text not null references public.shifts (id) on delete cascade,
  role text not null,
  label text not null,
  kind text not null,
  percent_bps integer not null default 0,
  categories text not null default '[]',
  basis_cents integer not null default 0,
  amount_cents integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint shift_tip_outs_user_present check (user_id <> ''),
  constraint shift_tip_outs_role_check check (role in ('server', 'bartender', 'barback', 'host', 'busser', 'other')),
  constraint shift_tip_outs_kind_check check (kind in ('percent', 'flat')),
  constraint shift_tip_outs_label_length check (char_length(label) between 1 and 40),
  constraint shift_tip_outs_percent_check check (percent_bps >= 0 and percent_bps <= 10000),
  constraint shift_tip_outs_categories_length check (char_length(categories) <= 500),
  constraint shift_tip_outs_money_check check (
    basis_cents >= 0 and basis_cents <= 100000000
    and amount_cents >= 0 and amount_cents <= 100000000
  )
);

create table public.tip_out_rules (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  role text not null,
  label text not null,
  kind text not null,
  percent_bps integer not null default 0,
  categories text not null default '[]',
  flat_cents integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint tip_out_rules_user_present check (user_id <> ''),
  constraint tip_out_rules_role_check check (role in ('server', 'bartender', 'barback', 'host', 'busser', 'other')),
  constraint tip_out_rules_kind_check check (kind in ('percent', 'flat')),
  constraint tip_out_rules_label_length check (char_length(label) between 1 and 40),
  constraint tip_out_rules_percent_check check (percent_bps >= 0 and percent_bps <= 10000),
  constraint tip_out_rules_categories_length check (char_length(categories) <= 500),
  constraint tip_out_rules_flat_check check (flat_cents >= 0 and flat_cents <= 100000000)
);

create table public.day_pools (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  date date not null,
  pooled boolean not null default false,
  share_cents integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint day_pools_user_present check (user_id <> ''),
  constraint day_pools_share_check check (share_cents >= 0 and share_cents <= 100000000),
  constraint day_pools_user_date unique (user_id, date)
);

create table public.preferences (
  user_id text primary key default (auth.jwt() ->> 'sub'),
  week_starts_on integer not null default 0,
  rules_configured boolean not null default false,
  updated_at timestamptz not null,
  constraint preferences_user_present check (user_id <> ''),
  constraint preferences_week_check check (week_starts_on >= 0 and week_starts_on <= 6)
);

create index shift_category_sales_shift_idx on public.shift_category_sales (shift_id, sort_order);
create index shift_tip_outs_shift_idx on public.shift_tip_outs (shift_id, sort_order);
create index tip_out_rules_user_idx on public.tip_out_rules (user_id, sort_order);
create index day_pools_user_date_idx on public.day_pools (user_id, date desc);

alter table public.shift_category_sales enable row level security;
alter table public.shift_tip_outs enable row level security;
alter table public.tip_out_rules enable row level security;
alter table public.day_pools enable row level security;
alter table public.preferences enable row level security;

alter table public.shift_category_sales force row level security;
alter table public.shift_tip_outs force row level security;
alter table public.tip_out_rules force row level security;
alter table public.day_pools force row level security;
alter table public.preferences force row level security;

revoke all on table public.shift_category_sales from anon, public;
revoke all on table public.shift_tip_outs from anon, public;
revoke all on table public.tip_out_rules from anon, public;
revoke all on table public.day_pools from anon, public;
revoke all on table public.preferences from anon, public;

grant select, insert, update, delete on table public.shift_category_sales to authenticated;
grant select, insert, update, delete on table public.shift_tip_outs to authenticated;
grant select, insert, update, delete on table public.tip_out_rules to authenticated;
grant select, insert, update, delete on table public.day_pools to authenticated;
grant select, insert, update, delete on table public.preferences to authenticated;

create policy shift_category_sales_select_own
on public.shift_category_sales
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_category_sales_insert_own
on public.shift_category_sales
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_category_sales_update_own
on public.shift_category_sales
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_category_sales_delete_own
on public.shift_category_sales
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_tip_outs_select_own
on public.shift_tip_outs
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_tip_outs_insert_own
on public.shift_tip_outs
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_tip_outs_update_own
on public.shift_tip_outs
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shift_tip_outs_delete_own
on public.shift_tip_outs
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_out_rules_select_own
on public.tip_out_rules
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_out_rules_insert_own
on public.tip_out_rules
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_out_rules_update_own
on public.tip_out_rules
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_out_rules_delete_own
on public.tip_out_rules
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy day_pools_select_own
on public.day_pools
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy day_pools_insert_own
on public.day_pools
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy day_pools_update_own
on public.day_pools
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy day_pools_delete_own
on public.day_pools
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy preferences_select_own
on public.preferences
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy preferences_insert_own
on public.preferences
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy preferences_update_own
on public.preferences
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy preferences_delete_own
on public.preferences
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create or replace function public.till_shift_child_owner()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change';
  end if;

  if not exists (
    select 1 from public.shifts
    where id = new.shift_id and user_id = new.user_id
  ) then
    raise exception 'shift does not belong to this user';
  end if;

  return new;
end;
$$;

create or replace function public.till_user_row_owner()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change';
  end if;
  return new;
end;
$$;

revoke all on function public.till_shift_child_owner() from public, anon;
revoke all on function public.till_user_row_owner() from public, anon;
grant execute on function public.till_shift_child_owner() to authenticated;
grant execute on function public.till_user_row_owner() to authenticated;

create trigger shift_category_sales_owner
before insert or update on public.shift_category_sales
for each row execute function public.till_shift_child_owner();

create trigger shift_tip_outs_owner
before insert or update on public.shift_tip_outs
for each row execute function public.till_shift_child_owner();

create trigger tip_out_rules_owner
before insert or update on public.tip_out_rules
for each row execute function public.till_user_row_owner();

create trigger day_pools_owner
before insert or update on public.day_pools
for each row execute function public.till_user_row_owner();

create trigger preferences_owner
before insert or update on public.preferences
for each row execute function public.till_user_row_owner();

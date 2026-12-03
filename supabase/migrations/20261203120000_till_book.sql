-- Till book: shifts, tip entries, and receipt photos.
--
-- Auth is Clerk's native Supabase integration. The app passes the Clerk
-- session token to supabase-js (`accessToken`). Supabase verifies that token
-- as a third-party JWT. `user_id` is the Clerk user id in `auth.jwt() ->> 'sub'`.
-- Do not use the deprecated Clerk JWT template or `auth.uid()`.

create table public.shifts (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  date date not null,
  start_minutes integer not null,
  end_minutes integer,
  role text not null,
  venue text not null default '',
  notes text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint shifts_user_present check (user_id <> ''),
  constraint shifts_start_check check (start_minutes >= 0 and start_minutes < 1440),
  constraint shifts_end_check check (end_minutes is null or (end_minutes > start_minutes and end_minutes <= 2160)),
  constraint shifts_role_check check (role in ('server', 'bartender', 'barback', 'host', 'busser', 'other')),
  constraint shifts_venue_length check (char_length(venue) <= 80)
);

create table public.tip_entries (
  id text primary key,
  user_id text not null default (auth.jwt() ->> 'sub'),
  shift_id text references public.shifts (id) on delete set null,
  occurred_at timestamptz not null,
  sales_cents integer not null,
  cash_tip_cents integer not null,
  card_tip_cents integer not null,
  notes text not null default '',
  ocr_text text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint tip_entries_user_present check (user_id <> ''),
  constraint tip_entries_money_check check (
    sales_cents >= 0 and sales_cents <= 10000000
    and cash_tip_cents >= 0 and cash_tip_cents <= 10000000
    and card_tip_cents >= 0 and card_tip_cents <= 10000000
    and (sales_cents > 0 or cash_tip_cents > 0 or card_tip_cents > 0)
  ),
  constraint tip_entries_notes_length check (char_length(notes) <= 240)
);

create table public.receipts (
  entry_id text primary key references public.tip_entries (id) on delete cascade,
  user_id text not null default (auth.jwt() ->> 'sub'),
  storage_path text not null,
  content_type text not null default 'image/jpeg',
  byte_size integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint receipts_user_present check (user_id <> ''),
  constraint receipts_path_owner check (storage_path = user_id || '/' || entry_id || '.jpg'),
  constraint receipts_byte_size check (byte_size is null or byte_size >= 0)
);

create index shifts_user_date_idx on public.shifts (user_id, date desc);
create index tip_entries_user_occurred_idx on public.tip_entries (user_id, occurred_at desc);
create index tip_entries_shift_idx on public.tip_entries (shift_id);

alter table public.shifts enable row level security;
alter table public.tip_entries enable row level security;
alter table public.receipts enable row level security;

alter table public.shifts force row level security;
alter table public.tip_entries force row level security;
alter table public.receipts force row level security;

revoke all on table public.shifts from anon, public;
revoke all on table public.tip_entries from anon, public;
revoke all on table public.receipts from anon, public;

grant select, insert, update, delete on table public.shifts to authenticated;
grant select, insert, update, delete on table public.tip_entries to authenticated;
grant select, insert, update, delete on table public.receipts to authenticated;

create policy shifts_select_own
on public.shifts
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy shifts_insert_own
on public.shifts
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shifts_update_own
on public.shifts
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy shifts_delete_own
on public.shifts
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_entries_select_own
on public.tip_entries
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_entries_insert_own
on public.tip_entries
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_entries_update_own
on public.tip_entries
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy tip_entries_delete_own
on public.tip_entries
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy receipts_select_own
on public.receipts
for select
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

create policy receipts_insert_own
on public.receipts
for insert
to authenticated
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy receipts_update_own
on public.receipts
for update
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id)
with check ((select auth.jwt() ->> 'sub') = user_id);

create policy receipts_delete_own
on public.receipts
for delete
to authenticated
using ((select auth.jwt() ->> 'sub') = user_id);

-- The photo bytes live in a private Storage bucket. The object name is
-- `{clerk user id}/{entry id}.jpg`, and the folder must match the JWT sub.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy receipts_storage_select_own
on storage.objects
for select
to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
);

create policy receipts_storage_insert_own
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
);

create policy receipts_storage_update_own
on storage.objects
for update
to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
)
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
);

create policy receipts_storage_delete_own
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
);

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
  end if;

  return new;
end;
$$;

revoke all on function public.till_same_owner() from public, anon;
grant execute on function public.till_same_owner() to authenticated;

create trigger shifts_owner
before insert or update on public.shifts
for each row execute function public.till_same_owner();

create trigger tip_entries_owner
before insert or update on public.tip_entries
for each row execute function public.till_same_owner();

create trigger receipts_owner
before insert or update on public.receipts
for each row execute function public.till_same_owner();

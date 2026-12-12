-- ============================================================
--  FindIT main database setup for Supabase
-- ============================================================
--
--  This is file 1 of 3. Run them in this order:
--    1. supabase-database.sql   tables, privacy rules, matching
--    2. supabase-admin.sql      make one login an admin
--    3. supabase-camera.sql     camera/photo Storage buckets
--
--  HOW TO USE
--  1. Create a free project at https://supabase.com
--  2. Open "SQL Editor" -> "New query"
--  3. Paste this whole file and press "Run"
--  4. Go to Project Settings -> API and copy:
--       - Project URL
--       - anon public key
--     Put both into config.js
--  5. Create one admin user in Authentication -> Users
--  6. Run supabase-admin.sql to make that user an admin.
--  7. Run supabase-camera.sql once for photo storage.
--
--  The anon key is safe to put in the browser. The rules below
--  decide what the browser is allowed to read and write.
-- ============================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ------------------------------------------------------------
-- 1. Reports table
-- ------------------------------------------------------------

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  report_type text not null check (report_type in ('Lost', 'Found')),
  category text not null check (length(trim(category)) > 0),
  subcategory text not null check (length(trim(subcategory)) > 0),
  description text not null check (length(description) between 1 and 2000),
  location text not null check (length(location) between 1 and 200),
  report_date date not null,
  contact text not null check (contact ~ '^[0-9]{1,10}$'),
  photo_path text,
  photo_paths text[],
  photo_mime text,
  phash bit(64),
  features jsonb,
  owner_token uuid,
  status text not null default 'Open' check (status in ('Open', 'Returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A Found report must always have a photo.
  constraint found_requires_photo
    check (report_type = 'Lost' or photo_path is not null)
);

-- If you already ran an older version of this schema, add the
-- new private photo columns without deleting any data.
alter table public.reports add column if not exists phash bit(64);
alter table public.reports add column if not exists features jsonb;
alter table public.reports add column if not exists photo_paths text[];
alter table public.reports add column if not exists owner_token uuid;

-- Older reports stored a single photo in photo_path. Copy it into the
-- new list so every report can show up to five photos.
update public.reports
set photo_paths = array[photo_path]
where photo_path is not null
  and photo_paths is null;

create index if not exists reports_created_idx
  on public.reports (created_at desc);

create index if not exists reports_type_idx
  on public.reports (report_type, status);

-- Keep updated_at current.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists reports_touch_updated_at on public.reports;
create trigger reports_touch_updated_at
  before update on public.reports
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 2. Row Level Security
-- ------------------------------------------------------------
--
-- The browser never reads the reports table directly.
-- It reads the public_reports view instead.
-- The two functions create_report() and match_reports()
-- run with extra permission, so they can see private details
-- without sending them to the browser.

alter table public.reports enable row level security;

-- ------------------------------------------------------------
-- 3. Public view (privacy guard)
-- ------------------------------------------------------------
--
-- Lost reports are public: description, location, date and photo.
-- Found reports only show category, subcategory, contact and status.
-- Found locations, dates, descriptions and photos stay hidden.

create or replace view public.public_reports
with (security_invoker = false) as
select
  id,
  report_type,
  category,
  subcategory,
  case
    when report_type = 'Lost' then description
    else null
  end as description,
  case when report_type = 'Lost' then location else null end as location,
  case when report_type = 'Lost' then report_date else null end as report_date,
  contact,
  case when report_type = 'Lost' then photo_path else null end as photo_path,
  case
    when report_type = 'Lost' then coalesce(
      photo_paths,
      case when photo_path is not null then array[photo_path] end
    )
    else null
  end as photo_paths,
  case
    when report_type = 'Lost' and photo_path is not null then true
    else false
  end as has_photo,
  status,
  created_at
from public.reports;

revoke all on public.public_reports from anon, authenticated;
grant select on public.public_reports to anon, authenticated;

-- ------------------------------------------------------------
-- 4. Realtime events
-- ------------------------------------------------------------
--
-- Browsers subscribe to this small table. It contains no private
-- report data, only a report id and the kind of change. A trigger
-- fills it automatically.

create table if not exists public.report_events (
  id bigint generated always as identity primary key,
  report_id uuid not null,
  event_type text not null
    check (event_type in ('created', 'updated', 'deleted')),
  created_at timestamptz not null default now()
);

alter table public.report_events enable row level security;

drop policy if exists "Public can read report events" on public.report_events;
create policy "Public can read report events"
  on public.report_events
  for select
  to anon, authenticated
  using (true);

grant select on public.report_events to anon, authenticated;

create or replace function public.log_report_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.report_events (report_id, event_type)
    values (old.id, 'deleted');
  elsif tg_op = 'UPDATE' then
    insert into public.report_events (report_id, event_type)
    values (new.id, 'updated');
  else
    insert into public.report_events (report_id, event_type)
    values (new.id, 'created');
  end if;
  return null;
end;
$$;

drop trigger if exists reports_log_event on public.reports;
create trigger reports_log_event
  after insert or update or delete on public.reports
  for each row execute function public.log_report_event();

-- Add report_events to Supabase Realtime once.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'report_events'
  ) then
    alter publication supabase_realtime add table public.report_events;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 5. Admin users
-- ------------------------------------------------------------
--
-- Create a user in Authentication -> Users first, then add that
-- user here. Only listed users can delete reports. The person who
-- filed a report can also mark it returned with resolve_report().

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid()
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists "Admins can read reports" on public.reports;
create policy "Admins can read reports"
  on public.reports
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update reports" on public.reports;
create policy "Admins can update reports"
  on public.reports
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete reports" on public.reports;
create policy "Admins can delete reports"
  on public.reports
  for delete
  to authenticated
  using (public.is_admin());

-- ------------------------------------------------------------
-- 6. Photo similarity helper
-- ------------------------------------------------------------
--
-- The browser computes a 64-bit perceptual hash and a small
-- colour signature. This function compares two signatures.
--   * 70% hash similarity (structure)
--   * 20% average colour
--   * 10% brightness and saturation

drop function if exists public.photo_similarity(bit, bit, jsonb, jsonb);

create or replace function public.photo_similarity(
  a_hash bit(64),
  b_hash bit(64),
  a_features jsonb,
  b_features jsonb
)
returns double precision
language plpgsql
immutable
as $$
declare
  hash_sim double precision;
  color_sim double precision;
  tone_sim double precision;
  ar double precision;
  ag double precision;
  ab double precision;
  br double precision;
  bg double precision;
  bb double precision;
  distance double precision;
begin
  if a_hash is null or b_hash is null then
    return 0;
  end if;

  -- XOR the two hashes. Each 1 is a different bit.
  hash_sim := 1.0 - (bit_count(a_hash # b_hash)::double precision / 64.0);

  ar := coalesce((a_features->'avg'->>0)::double precision, 128);
  ag := coalesce((a_features->'avg'->>1)::double precision, 128);
  ab := coalesce((a_features->'avg'->>2)::double precision, 128);
  br := coalesce((b_features->'avg'->>0)::double precision, 128);
  bg := coalesce((b_features->'avg'->>1)::double precision, 128);
  bb := coalesce((b_features->'avg'->>2)::double precision, 128);

  distance := sqrt(
    power(ar - br, 2) + power(ag - bg, 2) + power(ab - bb, 2)
  );
  color_sim := greatest(0, 1 - distance / 441.67);

  tone_sim := (
    (1 - abs(
      coalesce((a_features->>'bright')::double precision, 0.5)
      - coalesce((b_features->>'bright')::double precision, 0.5)
    ))
    + (1 - abs(
      coalesce((a_features->>'sat')::double precision, 0.5)
      - coalesce((b_features->>'sat')::double precision, 0.5)
    ))
  ) / 2.0;

  return least(1, greatest(0,
    0.70 * hash_sim + 0.20 * color_sim + 0.10 * tone_sim
  ));
end;
$$;

grant execute on function public.photo_similarity(bit, bit, jsonb, jsonb)
  to anon, authenticated;

-- ------------------------------------------------------------
-- 7. Create a report
-- ------------------------------------------------------------
--
-- The browser calls this function instead of inserting into the
-- table. It checks the fields and saves the report safely.

drop function if exists public.create_report(
  text, text, text, text, text, date, text, text, text, text, jsonb
);

drop function if exists public.create_report(
  text, text, text, text, text, date, text, text, text, text, jsonb, uuid
);

drop function if exists public.create_report(
  text, text, text, text, text, date, text, text, text, text, jsonb, uuid, text[]
);

drop function if exists public.create_report(
  text, text, text, text, text, date, text, text, text, text, jsonb, uuid, text[], uuid
);

create or replace function public.create_report(
  p_report_type text,
  p_category text,
  p_subcategory text,
  p_description text,
  p_location text,
  p_report_date date,
  p_contact text,
  p_photo_path text default null,
  p_photo_mime text default null,
  p_phash text default null,
  p_features jsonb default null,
  p_id uuid default null,
  p_photo_paths text[] default null,
  p_owner_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  -- If an offline report was already saved but the phone lost the
  -- reply, return the same id instead of creating a duplicate.
  if p_id is not null
    and exists (select 1 from public.reports where id = p_id)
  then
    return p_id;
  end if;

  if p_report_type not in ('Lost', 'Found') then
    raise exception 'Choose Lost or Found.';
  end if;
  if length(trim(coalesce(p_category, ''))) = 0 then
    raise exception 'Choose a category.';
  end if;
  if length(trim(coalesce(p_subcategory, ''))) = 0 then
    raise exception 'Choose a subcategory.';
  end if;
  if length(trim(coalesce(p_description, ''))) = 0 then
    raise exception 'Add a description.';
  end if;
  if length(p_description) > 2000 then
    raise exception 'The description is too long.';
  end if;
  if length(trim(coalesce(p_location, ''))) = 0 then
    raise exception 'Add the location.';
  end if;
  if length(p_location) > 200 then
    raise exception 'The location is too long.';
  end if;
  if p_contact !~ '^[0-9]{1,10}$' then
    raise exception 'Enter a contact number using 1 to 10 digits.';
  end if;
  if p_report_date is null then
    raise exception 'Choose a date.';
  end if;
  if p_report_date > current_date + 1 then
    raise exception 'The date cannot be in the future.';
  end if;
  if p_report_type = 'Found' and p_photo_path is null then
    raise exception 'A photo is required for every Found report.';
  end if;

  insert into public.reports (
    id, report_type, category, subcategory, description, location,
    report_date, contact, photo_path, photo_paths, photo_mime, phash,
    features, owner_token
  )
  values (
    coalesce(p_id, gen_random_uuid()),
    p_report_type,
    trim(p_category),
    trim(p_subcategory),
    trim(p_description),
    trim(p_location),
    p_report_date,
    p_contact,
    p_photo_path,
    case
      when p_photo_paths is not null and array_length(p_photo_paths, 1) > 0
        then p_photo_paths
      when p_photo_path is not null then array[p_photo_path]
      else null
    end,
    p_photo_mime,
    case
      when p_phash is null or length(p_phash) <> 64 then null
      else p_phash::bit(64)
    end,
    p_features,
    p_owner_token
  )
  returning id into new_id;

  return new_id;
end;
$$;

grant execute on function public.create_report(
  text, text, text, text, text, date, text, text, text, text, jsonb, uuid, text[], uuid
) to anon, authenticated;

-- ------------------------------------------------------------
-- 7b. The filer can mark their report returned
-- ------------------------------------------------------------
--
-- Visitors cannot delete reports. The person who filed a report
-- can close it as returned, even when Smart Match found nothing.
-- New reports carry a private owner token created and kept by the
-- device that filed them, so only that device can close the report.
-- An admin can always mark any report returned from the app.

drop function if exists public.resolve_report(uuid, uuid);
drop function if exists public.resolve_report(uuid, uuid, text);

create or replace function public.resolve_report(
  p_id uuid,
  p_token uuid default null,
  p_contact text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  changed integer;
begin
  if p_id is null or p_token is null then
    return false;
  end if;

  update public.reports
     set status = 'Returned',
         updated_at = now()
   where id = p_id
     and status = 'Open'
     and owner_token = p_token;

  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

grant execute on function public.resolve_report(uuid, uuid, text)
  to anon, authenticated;

-- ------------------------------------------------------------
-- 8. Internet date for the report form
-- ------------------------------------------------------------
--
-- The form shows "Date reported" automatically. Offline it uses
-- the device date. Online it asks this function for the real date,
-- so a phone with a wrong clock still files the correct day.

create or replace function public.server_today()
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone 'utc')::date;
$$;

grant execute on function public.server_today() to anon, authenticated;

-- ------------------------------------------------------------
-- 9. Smart Match
-- ------------------------------------------------------------
--
-- This function reads private Found details, compares them, and
-- returns only safe fields plus a score. It never returns a
-- Found location, date, description or photo.

drop function if exists public.match_reports(
  text, text, text, text, text, jsonb, int
);

create or replace function public.match_reports(
  p_report_type text,
  p_category text default '',
  p_subcategory text default '',
  p_description text default '',
  p_phash text default null,
  p_features jsonb default null,
  p_limit int default 12
)
returns table (
  id uuid,
  report_type text,
  category text,
  subcategory text,
  description text,
  contact text,
  photo_path text,
  has_photo boolean,
  score int,
  match_label text,
  reasons text[]
)
language sql
security definer
set search_path = public, extensions
as $$
  with candidates as (
    select
      r.*,
      case
        when trim(coalesce(p_category, '')) <> ''
          and lower(trim(r.category)) = lower(trim(p_category))
        then 30 else 0
      end as category_points,
      case
        when trim(coalesce(p_subcategory, '')) <> ''
        then 25 * similarity(lower(r.subcategory), lower(p_subcategory))
        else 0
      end as subcategory_points,
      case
        when trim(coalesce(p_description, '')) <> ''
        then 25 * similarity(lower(r.description), lower(p_description))
        else 0
      end as description_points,
      case
        when p_phash is not null
          and r.phash is not null
          and length(p_phash) = 64
        then 20 * public.photo_similarity(
          r.phash, p_phash::bit(64), r.features, p_features
        )
        else 0
      end as photo_points,
      (
        case when trim(coalesce(p_category, '')) <> '' then 30 else 0 end
        + case when trim(coalesce(p_subcategory, '')) <> '' then 25 else 0 end
        + case when trim(coalesce(p_description, '')) <> '' then 25 else 0 end
        + case
            when p_phash is not null and r.phash is not null
              and length(p_phash) = 64
            then 20 else 0
          end
      ) as total_weight
    from public.reports r
    where r.status = 'Open'
      and p_report_type in ('Lost', 'Found')
      and r.report_type = case
        when p_report_type = 'Lost' then 'Found' else 'Lost'
      end
  ),
  scored as (
    select
      c.*,
      case
        when c.total_weight > 0
        then round(
          (c.category_points + c.subcategory_points
           + c.description_points + c.photo_points)
          * 100.0 / c.total_weight
        )::int
        else 0
      end as final_score
    from candidates c
  )
  select
    s.id,
    s.report_type,
    s.category,
    s.subcategory,
    case
      when s.report_type = 'Lost' then s.description
      else null
    end as description,
    s.contact,
    case when s.report_type = 'Lost' then s.photo_path else null end,
    s.photo_path is not null,
    s.final_score,
    case
      when s.final_score >= 65 then 'Strong match'
      when s.final_score >= 45 then 'Possible match'
      else 'Weak match'
    end as match_label,
    array_remove(array[
      case when s.category_points > 0 then 'Same category' end,
      case when s.subcategory_points >= 11.25 then 'Similar subcategory' end,
      case when s.description_points >= 6.25 then 'Description words match' end,
      case when s.photo_points >= 11 then 'Similar photo' end
    ], null)::text[] as reasons
  from scored s
  where s.final_score >= 30
  order by s.final_score desc, s.created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 30));
$$;

grant execute on function public.match_reports(
  text, text, text, text, text, jsonb, int
) to anon, authenticated;

-- ------------------------------------------------------------
-- 10. Photo storage
-- ------------------------------------------------------------
--
-- Lost photos are public so they can appear on the board.
-- Found photos are private and only admins can read them.

insert into storage.buckets (id, name, public)
values ('lost-photos', 'lost-photos', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public)
values ('found-photos', 'found-photos', false)
on conflict (id) do update set public = false;

drop policy if exists "Public can read lost photos" on storage.objects;
create policy "Public can read lost photos"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'lost-photos');

drop policy if exists "Anyone can upload lost photos" on storage.objects;
create policy "Anyone can upload lost photos"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'lost-photos'
    and coalesce((metadata->>'size')::bigint, 0) <= 8 * 1024 * 1024
    and (
      coalesce(metadata->>'mimetype', '') ilike 'image/%'
      or lower(name) ~ '\.(jpe?g|jfif|pjpeg|png|apng|webp|gif|bmp|dib|avif|heic|heif|tiff?|ico|cur|svg|jxl|jp2|j2k|jpf|jpx|jpm|psd|tga|raw|cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|erf|kdc|dcr|x3f)$'
    )
  );

drop policy if exists "Admins can read found photos" on storage.objects;
create policy "Admins can read found photos"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'found-photos' and public.is_admin());

drop policy if exists "Anyone can upload found photos" on storage.objects;
create policy "Anyone can upload found photos"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'found-photos'
    and coalesce((metadata->>'size')::bigint, 0) <= 8 * 1024 * 1024
    and (
      coalesce(metadata->>'mimetype', '') ilike 'image/%'
      or lower(name) ~ '\.(jpe?g|jfif|pjpeg|png|apng|webp|gif|bmp|dib|avif|heic|heif|tiff?|ico|cur|svg|jxl|jp2|j2k|jpf|jpx|jpm|psd|tga|raw|cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|erf|kdc|dcr|x3f)$'
    )
  );

-- ------------------------------------------------------------
-- 11. Make yourself an admin
-- ------------------------------------------------------------
--
-- Use supabase-admin.sql for this step. It is kept separate so
-- you can re-run it safely after adding more admins.
--

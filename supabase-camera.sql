-- ============================================================
--  FindIT camera and photo storage
-- ============================================================
--
--  Run supabase-database.sql FIRST, then run this file once in
--  Supabase:
--    Dashboard -> SQL Editor -> New query -> paste -> Run
--
--  It sets up the two Storage buckets used by the camera and the
--  Add image picker:
--    lost-photos  : public read, anyone may upload an image
--    found-photos : admin read, anyone may upload an image
--
--  Safe to run more than once. It also repairs the error:
--    "new row violates row-level security policy"
--
--  Uploads are accepted when the browser reports any image/*
--  MIME type, or when the file name ends in one of the image
--  extensions below. The 8 MB limit is enforced.
--
--  Why the extension list exists: some browsers send an empty
--  or generic MIME type for formats such as .jfif, .heic or RAW
--  camera files. The extension check keeps those working.
--
--  Live camera capture also needs HTTPS (or localhost). GitHub
--  Pages provides HTTPS automatically.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Buckets
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('lost-photos', 'lost-photos', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public)
values ('found-photos', 'found-photos', false)
on conflict (id) do update set public = false;

-- ------------------------------------------------------------
-- 2. Lost photos
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 3. Found photos
-- ------------------------------------------------------------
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

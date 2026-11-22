-- ============================================================
-- 009  Admin-generated logins + uploaded media
-- Run in the Supabase SQL editor after 008.
-- ============================================================

-- 1. Members given a generated password must change it on first login.
alter table church.profiles
  add column if not exists must_change_password boolean not null default false;

-- 2. Public storage buckets for admin uploads.
--    public-photos : gallery images + monthly word / sermon thumbnails
--    church-videos : monthly word & prayer and sermon videos (uploaded instead of YouTube links)
--    file_size_limit is in bytes; Supabase's project-wide upload limit
--    (Settings → Storage) must be at least this big too.
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('public-photos', 'public-photos', true, 10485760),      -- 10 MB
  ('church-videos', 'church-videos', true, 524288000)      -- 500 MB
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit;
-- ============================================================
-- Church platform — full database setup (schema "church")
-- Paste the whole file into Supabase → SQL Editor → Run.
-- Safe to re-run: everything uses IF NOT EXISTS / ON CONFLICT.
--
-- BEFORE running the last block (first admin), create the admin
-- user in Supabase → Authentication → Users → Add user
-- (tick "Auto Confirm User") and put that email below.
-- ============================================================

create extension if not exists pgcrypto;
create schema if not exists church;
set search_path = church, public;

create or replace function church.set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;

-- ── Core tables ──────────────────────────────────────────────
create table if not exists roles (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  description text,
  permissions text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null references auth.users(id) on delete cascade,
  display_name text,
  email text,
  role_id uuid references roles(id),
  status text not null default 'active' check (status in ('active','suspended')),
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Older databases created profiles before this column existed
alter table profiles
  add column if not exists must_change_password boolean not null default false;

create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  description text,
  meeting_schedule text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence if not exists member_number_seq start 1;

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  member_number text unique not null
    default ('MBR-' || lpad(nextval('church.member_number_seq')::text, 5, '0')),
  profile_id uuid unique references profiles(id) on delete set null,
  full_name text not null,
  preferred_display_name text,
  date_of_birth date,
  birth_month int generated always as (extract(month from date_of_birth)::int) stored,
  birth_day   int generated always as (extract(day from date_of_birth)::int) stored,
  phone text,
  email text,
  address text,
  date_joined date,
  membership_status text not null default 'pending'
    check (membership_status in ('pending','active','inactive','transferred','deceased')),
  profile_photo_path text,
  profile_photo_status text not null default 'none'
    check (profile_photo_status in ('none','pending','approved','rejected')),
  profile_photo_updated_at timestamptz,
  profile_photo_updated_by uuid references profiles(id),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists members_birthday_idx on members (birth_month, birth_day);
create index if not exists members_name_idx  on members (lower(full_name));
create index if not exists members_phone_idx on members (phone);
create index if not exists members_email_idx on members (lower(email));

alter table departments
  add column if not exists leader_member_id           uuid references members(id),
  add column if not exists assistant_leader_member_id uuid references members(id);

create table if not exists member_departments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  role_in_department text,
  joined_at date not null default current_date,
  left_at date,
  status text not null default 'active' check (status in ('active','left'))
);
create unique index if not exists member_dept_active_uq
  on member_departments (member_id, department_id) where status = 'active';

create table if not exists birthday_preferences (
  id uuid primary key default gen_random_uuid(),
  member_id uuid unique not null references members(id) on delete cascade,
  public_birthday_name_allowed boolean not null default false,
  public_photo_allowed boolean not null default false,
  public_birthday_date_allowed boolean not null default false,
  announcement_design_allowed boolean not null default false,
  gallery_photo_allowed boolean not null default false,
  birthday_contact_preference text,
  consent_recorded_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists member_photo_submissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  file_path text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_by uuid references profiles(id),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  review_notes text
);

create table if not exists member_registration_requests (
  id uuid primary key default gen_random_uuid(),
  payload jsonb not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','needs_correction')),
  review_notes text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  member_id uuid references members(id),
  created_at timestamptz not null default now()
);

create table if not exists member_profile_edit_requests (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references members(id) on delete cascade,
  submitted_by uuid references profiles(id),
  full_name               text,
  preferred_display_name  text,
  phone                   text,
  email                   text,
  address                 text,
  date_of_birth           date,
  request_notes           text,
  status       text not null default 'pending'
                 check (status in ('pending','approved','rejected')),
  reviewed_by  uuid references profiles(id),
  reviewed_at  timestamptz,
  review_notes text,
  created_at   timestamptz not null default now()
);
create index if not exists profile_edit_requests_member_idx on member_profile_edit_requests (member_id);
create index if not exists profile_edit_requests_status_idx on member_profile_edit_requests (status);

create table if not exists website_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id bigserial primary key,
  actor_user_id uuid references profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_entity_idx on audit_logs (entity_type, entity_id);

-- ── Activities & content ─────────────────────────────────────
create table if not exists activity_categories (
  id   uuid primary key default gen_random_uuid(),
  name text unique not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists activities (
  id                       uuid primary key default gen_random_uuid(),
  title                    text not null,
  category_id              uuid references activity_categories(id),
  description              text,
  organizing_department_id uuid references departments(id),
  recurrence_rule          text,
  default_venue            text,
  status                   text not null default 'active' check (status in ('active','archived')),
  visibility               text not null default 'public'
                             check (visibility in ('public','members_only','private')),
  created_by               uuid references profiles(id),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table if not exists activity_occurrences (
  id                    uuid primary key default gen_random_uuid(),
  activity_id           uuid not null references activities(id) on delete cascade,
  title                 text,
  start_at              timestamptz not null,
  end_at                timestamptz,
  venue                 text,
  description           text,
  cover_image_path      text,
  occurrence_status     text not null default 'scheduled'
                          check (occurrence_status in
                            ('draft','scheduled','published','completed','cancelled','archived')),
  registration_required boolean not null default false,
  registration_deadline timestamptz,
  published_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists ao_start_idx    on activity_occurrences (start_at);
create index if not exists ao_status_idx   on activity_occurrences (occurrence_status);
create index if not exists ao_activity_idx on activity_occurrences (activity_id);

create table if not exists activity_reports (
  id                      uuid primary key default gen_random_uuid(),
  activity_occurrence_id  uuid unique not null references activity_occurrences(id) on delete cascade,
  report_summary          text,
  attendance_total        int,
  outcomes                text,
  challenges              text,
  follow_up_actions       text,
  submitted_by            uuid references profiles(id),
  submitted_at            timestamptz not null default now(),
  status                  text not null default 'draft' check (status in ('draft','submitted','approved'))
);

create table if not exists event_registrations (
  id                     uuid primary key default gen_random_uuid(),
  activity_occurrence_id uuid not null references activity_occurrences(id) on delete cascade,
  member_id              uuid references members(id),
  guest_name             text,
  guest_email            text,
  guest_phone            text,
  status                 text not null default 'registered'
                           check (status in ('registered','cancelled','attended')),
  registered_at          timestamptz not null default now()
);
create unique index if not exists event_reg_member_uq
  on event_registrations (activity_occurrence_id, member_id) where member_id is not null;

create table if not exists monthly_word_prayer (
  id                   uuid primary key default gen_random_uuid(),
  month                int  not null check (month between 1 and 12),
  year                 int  not null check (year >= 2000),
  title                text not null,
  pastor_name          text,
  video_url            text,
  thumbnail_path       text,
  message_description  text,
  prayer_focus         text,
  scripture_reference  text,
  prayer_points        jsonb not null default '[]',
  publication_status   text not null default 'draft'
                         check (publication_status in ('draft','published','archived')),
  published_at         timestamptz,
  created_by           uuid references profiles(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (year, month)
);

create table if not exists sermons (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  preacher_name       text,
  sermon_date         date,
  scripture_reference text,
  category            text,
  description         text,
  video_url           text,
  audio_url           text,
  thumbnail_path      text,
  publication_status  text not null default 'draft'
                        check (publication_status in ('draft','published','archived')),
  created_by          uuid references profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists sermons_date_idx on sermons (sermon_date desc);

create table if not exists announcements (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  body            text not null,
  target_audience text not null default 'public'
                    check (target_audience in ('public','members','department','leadership')),
  department_id   uuid references departments(id),
  image_path      text,
  published_at    timestamptz,
  expires_at      timestamptz,
  status          text not null default 'draft'
                    check (status in ('draft','published','expired','archived')),
  created_by      uuid references profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists ann_status_idx on announcements (status, published_at desc);

create table if not exists gallery_albums (
  id                     uuid primary key default gen_random_uuid(),
  title                  text not null,
  description            text,
  activity_occurrence_id uuid references activity_occurrences(id),
  album_date             date,
  visibility             text not null default 'public'
                           check (visibility in ('public','members_only','private')),
  cover_image_path       text,
  created_by             uuid references profiles(id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table if not exists gallery_media (
  id                 uuid primary key default gen_random_uuid(),
  album_id           uuid not null references gallery_albums(id) on delete cascade,
  file_path          text not null,
  media_type         text not null default 'image' check (media_type in ('image','video')),
  caption            text,
  display_order      int not null default 0,
  publication_status text not null default 'published'
                       check (publication_status in ('published','archived')),
  created_by         uuid references profiles(id),
  created_at         timestamptz not null default now()
);

create table if not exists media_member_tags (
  id              uuid primary key default gen_random_uuid(),
  media_id        uuid not null references gallery_media(id) on delete cascade,
  member_id       uuid not null references members(id) on delete cascade,
  tagged_by       uuid references profiles(id),
  approval_status text not null default 'approved'
                    check (approval_status in ('pending','approved','rejected')),
  created_at      timestamptz not null default now(),
  unique (media_id, member_id)
);

create table if not exists visitors (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  email                text,
  phone                text,
  visit_date           date not null default current_date,
  service_attended     text,
  message              text,
  follow_up_permission boolean not null default false,
  follow_up_status     text not null default 'new'
                         check (follow_up_status in ('new','contacted','converted','closed','no_response')),
  assigned_to          uuid references profiles(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ── updated_at triggers ──────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['profiles','members','departments','birthday_preferences',
                           'activities','activity_occurrences','monthly_word_prayer',
                           'sermons','announcements','gallery_albums','visitors']
  loop
    execute format('drop trigger if exists t_%1$s_upd on church.%1$I', t);
    execute format('create trigger t_%1$s_upd before update on church.%1$I
                    for each row execute function church.set_updated_at()', t);
  end loop;
end $$;

-- ── Views ────────────────────────────────────────────────────
create or replace view public_birthdays as
select
  m.id,
  coalesce(m.preferred_display_name, m.full_name) as display_name,
  case when bp.public_photo_allowed and m.profile_photo_status = 'approved'
       then m.profile_photo_path end as photo_path,
  m.birth_month,
  m.birth_day,
  bp.public_birthday_date_allowed as date_allowed,
  (select d.name from member_departments md
     join departments d on d.id = md.department_id
    where md.member_id = m.id and md.status = 'active'
    order by md.joined_at limit 1) as department
from members m
join birthday_preferences bp on bp.member_id = m.id
where m.membership_status = 'active'
  and m.date_of_birth is not null
  and bp.public_birthday_name_allowed;

create or replace view admin_members_with_role as
select
  m.id, m.member_number, m.full_name, m.preferred_display_name,
  m.membership_status, m.profile_photo_path, m.profile_photo_status,
  m.date_joined, m.date_of_birth, m.phone, m.email, m.address,
  m.admin_notes, m.created_at, m.updated_at,
  p.id     as profile_id,
  p.status as account_status,
  r.name   as role,
  (p.id is not null) as has_login
from members m
left join profiles p on p.id = m.profile_id
left join roles    r on r.id = p.role_id;

-- ── Row level security (backend connects as owner and bypasses it) ──
do $$
declare t text;
begin
  foreach t in array array['roles','profiles','departments','members','member_departments',
                           'birthday_preferences','member_photo_submissions',
                           'member_registration_requests','member_profile_edit_requests',
                           'website_settings','audit_logs','activity_categories','activities',
                           'activity_occurrences','activity_reports','event_registrations',
                           'monthly_word_prayer','sermons','announcements','gallery_albums',
                           'gallery_media','media_member_tags','visitors']
  loop
    execute format('alter table church.%I enable row level security', t);
  end loop;
end $$;

revoke all on church.public_birthdays, church.admin_members_with_role from anon, authenticated;

drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles for select to authenticated
  using (auth_user_id = auth.uid());

drop policy if exists members_self on members;
create policy members_self on members for select to authenticated
  using (profile_id in (select id from church.profiles where auth_user_id = auth.uid()));

drop policy if exists prefs_self on birthday_preferences;
create policy prefs_self on birthday_preferences for select to authenticated
  using (member_id in (select m.id from church.members m join church.profiles p on p.id = m.profile_id
                       where p.auth_user_id = auth.uid()));

drop policy if exists edit_req_self_read on member_profile_edit_requests;
create policy edit_req_self_read on member_profile_edit_requests for select to authenticated
  using (member_id in (select m.id from church.members m join church.profiles p on p.id = m.profile_id
                       where p.auth_user_id = auth.uid()));

-- ── Seed data ────────────────────────────────────────────────
insert into roles (name, description, permissions) values
 ('super_admin','Full access', '{"*"}'),
 ('pastor','Leadership', '{"members:read","birthdays:manage","audit:read","content:manage","activities:manage"}'),
 ('secretary','Membership & records', '{"members:read","members:read_sensitive","members:write","birthdays:manage","photos:review","registrations:review","content:manage","activities:manage"}'),
 ('birthday_coordinator','Birthday care', '{"members:read","birthdays:manage"}'),
 ('media_team','Media', '{"members:read","photos:review","content:manage","activities:manage"}'),
 ('member','Church member','{}')
on conflict (name) do nothing;

insert into website_settings (key, value) values
 ('church_name', '"Your Church Name"'),
 ('tagline', '"A family growing together in faith, love, and service."'),
 ('service_times', '"Sundays 9:00 AM · Bible Study Wednesdays 6:00 PM"'),
 ('address', '"Church address here"'),
 ('timezone', '"Africa/Lagos"'),
 ('leap_day_rule', '"feb28"'),
 ('photo_policy', '"approval"')
on conflict (key) do nothing;

insert into departments (name) values
 ('Choir'),('Ushering'),('Media and Technical'),('Youth Fellowship'),('Children''s Church'),
 ('Evangelism'),('Welfare'),('Prayer Team'),('Bible Study'),('Men''s Fellowship'),('Women''s Fellowship')
on conflict (name) do nothing;

insert into activity_categories (name) values
  ('Sunday Worship Service'),('Bible Study'),('Prayer Meeting'),
  ('Youth Fellowship'),('Choir Rehearsal'),('Workers Meeting'),
  ('Evangelism and Outreach'),('Church Anniversary'),
  ('Easter Celebration'),('Christmas Celebration'),
  ('Annual Thanksgiving'),('Convention and Conference'),
  ('Children''s Program'),('Welfare Activity'),
  ('Departmental Meeting'),('Special Service')
on conflict (name) do nothing;

-- ── Storage buckets ──────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit) values
  ('public-photos', 'public-photos', true, 10485760),
  ('church-videos', 'church-videos', true, 524288000),
  ('member-photos', 'member-photos', false, 10485760)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit;

-- ── First admin ──────────────────────────────────────────────
-- Change the email to the user you created under Authentication → Users.
insert into church.profiles (auth_user_id, display_name, email, role_id)
select u.id, 'Admin', u.email, (select id from church.roles where name = 'super_admin')
from auth.users u
where lower(u.email) = lower('ADMIN_EMAIL_HERE')
on conflict (auth_user_id) do update
  set role_id = excluded.role_id, status = 'active';

-- Check: this should return one row with role = super_admin
select p.email, r.name as role, p.status
from church.profiles p join church.roles r on r.id = p.role_id
where r.name = 'super_admin';

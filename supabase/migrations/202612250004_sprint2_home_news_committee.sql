-- Sprint 2 Schema: Announcements, Emergency Contacts, Committee Profile & Members, and Public Media Bucket

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) >= 3 and char_length(title) <= 180),
  body text not null check (char_length(trim(body)) >= 5),
  category text not null default 'pengumuman'
    check (category in ('pengumuman', 'berita', 'kegiatan', 'penting')),
  image_url text,
  is_pinned boolean not null default false,
  is_published boolean not null default true,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.committee_profile (
  id integer primary key default 1 check (id = 1),
  period_label text not null default 'Periode 2026 - 2029',
  vision text not null default '',
  mission text not null default '',
  about text not null default '',
  contact_info text not null default '',
  banner_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.committee_profile (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.committee_members (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  position_title text not null check (char_length(trim(position_title)) >= 2 and char_length(position_title) <= 100),
  sort_order integer not null default 10 check (sort_order >= 0 and sort_order <= 999),
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_announcements_feed
  on public.announcements (is_published, is_pinned desc, created_at desc);
create index if not exists idx_announcements_author_id
  on public.announcements (author_id);
create index if not exists idx_committee_members_sort
  on public.committee_members (sort_order asc, created_at asc);

-- Updated-at triggers
drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_committee_profile_updated_at on public.committee_profile;
create trigger trg_committee_profile_updated_at
  before update on public.committee_profile
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_committee_members_updated_at on public.committee_members;
create trigger trg_committee_members_updated_at
  before update on public.committee_members
  for each row execute function app_private.set_updated_at();

-- Enable RLS
alter table public.announcements enable row level security;
alter table public.committee_profile enable row level security;
alter table public.committee_members enable row level security;

-- RLS Policies: announcements
create policy "Announcements select published or admin"
  on public.announcements for select
  to authenticated
  using (is_published = true or app_private.is_admin());

create policy "Announcements insert admin only"
  on public.announcements for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Announcements update admin only"
  on public.announcements for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Announcements delete admin only"
  on public.announcements for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: committee_profile
create policy "Committee profile select authenticated"
  on public.committee_profile for select
  to authenticated
  using (true);

create policy "Committee profile update admin only"
  on public.committee_profile for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

-- RLS Policies: committee_members
create policy "Committee members select authenticated"
  on public.committee_members for select
  to authenticated
  using (true);

create policy "Committee members insert admin only"
  on public.committee_members for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Committee members update admin only"
  on public.committee_members for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Committee members delete admin only"
  on public.committee_members for delete
  to authenticated
  using (app_private.is_admin());

-- Public media bucket for non-sensitive news & committee images (separate from private KTP/KK bucket)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'public-media',
  'public-media',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Public media readable by authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'public-media');

create policy "Public media insert admin only"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'public-media' and app_private.is_admin());

create policy "Public media update admin only"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'public-media' and app_private.is_admin())
  with check (bucket_id = 'public-media' and app_private.is_admin());

create policy "Public media delete admin only"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'public-media' and app_private.is_admin());

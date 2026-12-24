-- Sprint 3 Schema: Household Members, Private Resident Documents (KTP/KK/Photo), and Private Storage Bucket

create table if not exists public.household_members (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2 and char_length(full_name) <= 120),
  relationship text not null default 'lainnya'
    check (relationship in ('pasangan', 'anak', 'orang_tua', 'kerabat', 'art', 'lainnya')),
  nik text not null default '' check (nik = '' or nik ~ '^[0-9]{16}$'),
  phone text not null default '' check (char_length(phone) <= 30),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resident_documents (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  doc_type text not null check (doc_type in ('ktp', 'kk', 'photo')),
  storage_path text not null,
  file_name text not null default '',
  mime_type text not null default 'image/jpeg',
  file_size_bytes integer not null default 0 check (file_size_bytes >= 0),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected')),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (house_id, doc_type)
);

-- Indexes
create index if not exists idx_household_members_house_id
  on public.household_members (house_id, is_active);
create index if not exists idx_resident_documents_house_id
  on public.resident_documents (house_id);
create index if not exists idx_resident_documents_uploaded_by
  on public.resident_documents (uploaded_by);
create index if not exists idx_resident_documents_verified_by
  on public.resident_documents (verified_by);

-- Updated-at triggers
drop trigger if exists trg_household_members_updated_at on public.household_members;
create trigger trg_household_members_updated_at
  before update on public.household_members
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_resident_documents_updated_at on public.resident_documents;
create trigger trg_resident_documents_updated_at
  before update on public.resident_documents
  for each row execute function app_private.set_updated_at();

-- Enable RLS
alter table public.household_members enable row level security;
alter table public.resident_documents enable row level security;

-- RLS Policies: household_members (own house Head of Household or Admin)
create policy "Household members select own house or admin"
  on public.household_members for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Household members insert own house or admin"
  on public.household_members for insert
  to authenticated
  with check (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Household members update own house or admin"
  on public.household_members for update
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  )
  with check (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Household members delete own house or admin"
  on public.household_members for delete
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

-- RLS Policies: resident_documents (strictly private to own house or Admin)
create policy "Resident documents select own house or admin"
  on public.resident_documents for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Resident documents insert own house or admin"
  on public.resident_documents for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and exists (
        select 1 from public.houses h
        where h.id = house_id and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Resident documents update own house or admin"
  on public.resident_documents for update
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  )
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and verification_status = 'pending'
      and exists (
        select 1 from public.houses h
        where h.id = house_id and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Resident documents delete own house or admin"
  on public.resident_documents for delete
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

-- Private storage bucket for KTP, KK, and profile photos (public = false)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resident-documents',
  'resident-documents',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Storage RLS for resident-documents: path prefix is <house_id>/<doc_type>.<ext>
create policy "Private docs select own house or admin"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Private docs insert own house or admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Private docs update own house or admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  )
  with check (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Private docs delete own house or admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

-- Sprint 1 Foundation Schema for Perumahan GVUB LCS
-- Enforces:
-- 1) 1 active Head of Household per house unit
-- 2) Block + numeric house numbering (e.g. D1 No 2, B No 11, F4 No 3) with natural sort index
-- 3) NIK-based registration -> Admin approval -> Password activation -> Active account flow
-- 4) Active/Inactive vacant house management and water flat/metered readiness
-- 5) Strict Row Level Security on all public tables

create schema if not exists app_private;

-- Timestamp maintenance helper in non-exposed schema
create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Global complex settings (singleton row id = 1)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  complex_name text not null default 'Perumahan GVUB LCS',
  arrears_visibility_mode text not null default 'private_only'
    check (arrears_visibility_mode in ('private_only', 'all_residents')),
  water_billing_mode text not null default 'flat'
    check (water_billing_mode in ('flat', 'metered')),
  water_flat_rate integer not null default 0 check (water_flat_rate >= 0),
  water_rate_per_m3 integer not null default 0 check (water_rate_per_m3 >= 0),
  sampah_rate integer not null default 0 check (sampah_rate >= 0),
  keamanan_rate integer not null default 0 check (keamanan_rate >= 0),
  emergency_contacts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;

-- Profiles linked 1:1 with auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('admin', 'user')),
  nik text not null unique check (nik ~ '^[0-9]{16}$'),
  full_name text not null default '',
  phone text not null default '',
  kk_number text not null default '',
  avatar_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Non-exposed admin check helper (avoids RLS recursion on profiles and keeps role check live)
create or replace function app_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

revoke all on function app_private.is_admin() from public;
grant execute on function app_private.is_admin() to authenticated;

-- Master ~240 House Units
create table if not exists public.houses (
  id uuid primary key default gen_random_uuid(),
  block text not null check (block ~ '^[A-Z]+[0-9]*$'),
  house_number integer not null check (house_number > 0 and house_number <= 9999),
  display_label text generated always as (block || ' No ' || house_number::text) stored,
  block_prefix text generated always as (regexp_replace(block, '[0-9]+$', '')) stored,
  block_num integer generated always as (
    coalesce(nullif(regexp_replace(block, '^[A-Z]+', ''), ''), '0')::integer
  ) stored,
  status text not null default 'active' check (status in ('active', 'inactive')),
  occupancy_type text not null default 'owner'
    check (occupancy_type in ('owner', 'tenant', 'vacant')),
  head_of_household_id uuid unique references public.profiles(id) on delete set null,
  notes text not null default '',
  deactivated_at timestamptz,
  deactivated_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (block, house_number)
);

-- NIK + House Number Registration & Activation Workflow
create table if not exists public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  nik text not null check (nik ~ '^[0-9]{16}$'),
  house_id uuid not null references public.houses(id) on delete cascade,
  applicant_name text not null default '',
  status text not null default 'pending_approval'
    check (status in ('pending_approval', 'approved_awaiting_password', 'active', 'rejected')),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  activated_at timestamptz,
  rejection_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Resident requests to deactivate/reactivate vacant house (approved by Admin)
create table if not exists public.house_status_requests (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete cascade,
  target_status text not null check (target_status in ('inactive', 'active')),
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for natural sorting, filtering 240+ houses, and foreign keys
create index if not exists idx_houses_natural_order
  on public.houses (block_prefix, block_num, house_number);
create index if not exists idx_houses_status
  on public.houses (status);
create index if not exists idx_houses_display_label
  on public.houses (display_label);
create index if not exists idx_profiles_role
  on public.profiles (role);

create index if not exists idx_registration_requests_status
  on public.registration_requests (status, created_at desc);
create index if not exists idx_registration_requests_house_id
  on public.registration_requests (house_id);
create index if not exists idx_registration_requests_nik
  on public.registration_requests (nik);

-- Prevent duplicate open/active registrations for the same NIK or same House
create unique index if not exists idx_reg_unique_open_nik
  on public.registration_requests (nik)
  where status in ('pending_approval', 'approved_awaiting_password', 'active');

create unique index if not exists idx_reg_unique_open_house
  on public.registration_requests (house_id)
  where status in ('pending_approval', 'approved_awaiting_password', 'active');

create index if not exists idx_house_status_requests_status
  on public.house_status_requests (status, created_at desc);
create index if not exists idx_house_status_requests_house_id
  on public.house_status_requests (house_id);
create index if not exists idx_house_status_requests_requested_by
  on public.house_status_requests (requested_by);

-- Updated-at triggers
drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_houses_updated_at on public.houses;
create trigger trg_houses_updated_at
  before update on public.houses
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_registration_requests_updated_at on public.registration_requests;
create trigger trg_registration_requests_updated_at
  before update on public.registration_requests
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_house_status_requests_updated_at on public.house_status_requests;
create trigger trg_house_status_requests_updated_at
  before update on public.house_status_requests
  for each row execute function app_private.set_updated_at();

-- Enable Row Level Security on every public table
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.houses enable row level security;
alter table public.registration_requests enable row level security;
alter table public.house_status_requests enable row level security;

-- RLS Policies: app_settings
create policy "Authenticated users can read complex settings"
  on public.app_settings for select
  to authenticated
  using (true);

create policy "Admins can update complex settings"
  on public.app_settings for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

-- RLS Policies: profiles
create policy "Users can read own profile or admin reads all"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or app_private.is_admin());

create policy "Users can update own non-role fields"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id and role = 'user');

create policy "Admins can manage profiles"
  on public.profiles for all
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

-- RLS Policies: houses
create policy "Users can read own house or admin reads all houses"
  on public.houses for select
  to authenticated
  using (head_of_household_id = (select auth.uid()) or app_private.is_admin());

create policy "Admins can insert houses"
  on public.houses for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Admins can update houses"
  on public.houses for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Admins can delete unassigned houses"
  on public.houses for delete
  to authenticated
  using (app_private.is_admin() and head_of_household_id is null);

-- RLS Policies: registration_requests (admin-managed; public lookup handled strictly via server API)
create policy "Admins can read all registration requests"
  on public.registration_requests for select
  to authenticated
  using (app_private.is_admin());

create policy "Admins can update registration requests"
  on public.registration_requests for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Admins can delete registration requests"
  on public.registration_requests for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: house_status_requests
create policy "Users can read own house status requests or admin reads all"
  on public.house_status_requests for select
  to authenticated
  using (requested_by = (select auth.uid()) or app_private.is_admin());

create policy "Users can submit status request for own house"
  on public.house_status_requests for insert
  to authenticated
  with check (
    requested_by = (select auth.uid())
    and exists (
      select 1 from public.houses h
      where h.id = house_id
        and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Admins can review house status requests"
  on public.house_status_requests for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

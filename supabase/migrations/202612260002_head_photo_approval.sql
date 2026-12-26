-- Add Head of Household photo approval workflow columns to profiles
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists pending_avatar_url text,
  add column if not exists avatar_status text not null default 'none',
  add column if not exists avatar_rejection_reason text not null default '',
  add column if not exists avatar_reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists avatar_reviewed_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_avatar_status_check;

alter table public.profiles
  add constraint profiles_avatar_status_check
  check (avatar_status in ('none', 'pending', 'approved', 'rejected'));

create index if not exists idx_profiles_avatar_status_pending
  on public.profiles (avatar_status)
  where avatar_status = 'pending';

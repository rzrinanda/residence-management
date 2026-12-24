-- Allow multiple Admin accounts to sign in with username + password without requiring NIK

alter table public.profiles
  alter column nik drop not null;

alter table public.profiles
  add column if not exists username text unique
    check (username is null or username ~ '^[a-z0-9._-]{3,40}$');

alter table public.profiles
  drop constraint if exists profiles_identity_by_role_check;

alter table public.profiles
  add constraint profiles_identity_by_role_check
  check (
    (role = 'user' and nik is not null)
    or (role = 'admin' and username is not null)
  );

create index if not exists idx_profiles_username
  on public.profiles (username)
  where username is not null;

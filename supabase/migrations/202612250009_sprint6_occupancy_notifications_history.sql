-- Sprint 6 Schema: Resident Change Logs & Admin Change Notifications with Pagination/Filter/Sort Indexes

create table if not exists public.resident_change_logs (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('profil', 'penghuni', 'dokumen', 'hunian')),
  action text not null check (char_length(trim(action)) >= 2 and char_length(action) <= 60),
  summary text not null check (char_length(trim(summary)) >= 3 and char_length(summary) <= 300),
  before_data jsonb,
  after_data jsonb,
  is_read_by_admin boolean not null default false,
  read_by uuid references public.profiles(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- Indexes optimized for server-side pagination, filtering, sorting, and unread badge counting
create index if not exists idx_change_logs_created_at
  on public.resident_change_logs (created_at desc);
create index if not exists idx_change_logs_house_created
  on public.resident_change_logs (house_id, created_at desc);
create index if not exists idx_change_logs_category_created
  on public.resident_change_logs (category, created_at desc);
create index if not exists idx_change_logs_unread_admin
  on public.resident_change_logs (is_read_by_admin, created_at desc)
  where is_read_by_admin = false;
create index if not exists idx_change_logs_actor_id
  on public.resident_change_logs (actor_id);
create index if not exists idx_change_logs_read_by
  on public.resident_change_logs (read_by);

alter table public.resident_change_logs enable row level security;

create policy "Change logs select own house or admin"
  on public.resident_change_logs for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Change logs insert own house or admin"
  on public.resident_change_logs for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (
      actor_id = (select auth.uid())
      and is_read_by_admin = false
      and exists (
        select 1 from public.houses h
        where h.id = house_id and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Change logs update admin read state only"
  on public.resident_change_logs for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

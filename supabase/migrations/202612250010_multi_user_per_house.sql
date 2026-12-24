-- Support configurable max_users_per_house (default 2) and household member promotion to login user

alter table public.app_settings
  add column if not exists max_users_per_house integer not null default 2
    check (max_users_per_house between 1 and 10);

alter table public.registration_requests
  add column if not exists member_role text not null default 'head'
    check (member_role in ('head', 'member'));

-- Replace open-house unique index so 1 house still allows max 1 head, while allowing additional members up to max_users_per_house
drop index if exists idx_reg_unique_open_house;
create unique index if not exists idx_reg_unique_open_house_head
  on public.registration_requests (house_id)
  where member_role = 'head' and status in ('pending_approval', 'approved_awaiting_password', 'active');

-- House-to-User membership table (enforces 1 user -> 1 house, and max 1 'head' per house)
create table if not exists public.house_users (
  house_id uuid not null references public.houses(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  member_role text not null default 'head' check (member_role in ('head', 'member')),
  created_at timestamptz not null default now(),
  primary key (house_id, user_id)
);

create unique index if not exists idx_house_users_unique_head
  on public.house_users (house_id)
  where member_role = 'head';

create index if not exists idx_house_users_house_id
  on public.house_users (house_id);

-- Backfill existing heads of household into house_users
insert into public.house_users (house_id, user_id, member_role)
select id, head_of_household_id, 'head'
from public.houses
where head_of_household_id is not null
on conflict (user_id) do nothing;

-- Non-exposed helper checking whether current authenticated user belongs to a house
create or replace function app_private.is_house_member(target_house_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.house_users hu
    where hu.house_id = target_house_id
      and hu.user_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.houses h
    where h.id = target_house_id
      and h.head_of_household_id = (select auth.uid())
  );
$$;

revoke all on function app_private.is_house_member(uuid) from public;
grant execute on function app_private.is_house_member(uuid) to authenticated;

alter table public.house_users enable row level security;

create policy "House users select own house or admin"
  on public.house_users for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

create policy "House users manage admin only"
  on public.house_users for insert
  to authenticated
  with check (app_private.is_admin());

create policy "House users delete admin only"
  on public.house_users for delete
  to authenticated
  using (app_private.is_admin());

-- Update existing house-scoped SELECT/mutation RLS policies to recognize all house_users (both head and member)
drop policy if exists "Users can read own house or admin reads all houses" on public.houses;
create policy "Users can read own house or admin reads all houses"
  on public.houses for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(id));

drop policy if exists "Household members select own house or admin" on public.household_members;
create policy "Household members select own house or admin"
  on public.household_members for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Household members insert own house or admin" on public.household_members;
create policy "Household members insert own house or admin"
  on public.household_members for insert
  to authenticated
  with check (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Household members update own house or admin" on public.household_members;
create policy "Household members update own house or admin"
  on public.household_members for update
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id))
  with check (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Household members delete own house or admin" on public.household_members;
create policy "Household members delete own house or admin"
  on public.household_members for delete
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Resident documents select own house or admin" on public.resident_documents;
create policy "Resident documents select own house or admin"
  on public.resident_documents for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Resident documents insert own house or admin" on public.resident_documents;
create policy "Resident documents insert own house or admin"
  on public.resident_documents for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (uploaded_by = (select auth.uid()) and app_private.is_house_member(house_id))
  );

drop policy if exists "Resident documents update own house or admin" on public.resident_documents;
create policy "Resident documents update own house or admin"
  on public.resident_documents for update
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id))
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and verification_status = 'pending'
      and app_private.is_house_member(house_id)
    )
  );

drop policy if exists "Billing items select own house or admin" on public.billing_items;
create policy "Billing items select own house or admin"
  on public.billing_items for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Billing items update own house pending or admin" on public.billing_items;
create policy "Billing items update own house pending or admin"
  on public.billing_items for update
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id))
  with check (
    app_private.is_admin()
    or (status = 'pending_verification' and app_private.is_house_member(house_id))
  );

drop policy if exists "Payments select own house or admin" on public.payments;
create policy "Payments select own house or admin"
  on public.payments for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Payments insert own house" on public.payments;
create policy "Payments insert own house"
  on public.payments for insert
  to authenticated
  with check (
    submitted_by = (select auth.uid())
    and status = 'pending_verification'
    and app_private.is_house_member(house_id)
  );

drop policy if exists "Change logs select own house or admin" on public.resident_change_logs;
create policy "Change logs select own house or admin"
  on public.resident_change_logs for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

drop policy if exists "Change logs insert own house or admin" on public.resident_change_logs;
create policy "Change logs insert own house or admin"
  on public.resident_change_logs for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (
      actor_id = (select auth.uid())
      and is_read_by_admin = false
      and app_private.is_house_member(house_id)
    )
  );

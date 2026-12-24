-- Sprint 4 Schema: Bank Accounts, Itemized Billing (Air, Sampah, Keamanan + Meter-Ready), Payments, Receipts, Private Proof Bucket

create sequence if not exists public.receipt_seq start 1;

create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null check (char_length(trim(bank_name)) >= 2 and char_length(bank_name) <= 60),
  account_number text not null check (char_length(trim(account_number)) >= 5 and char_length(account_number) <= 40),
  account_holder text not null check (char_length(trim(account_holder)) >= 2 and char_length(account_holder) <= 120),
  is_active boolean not null default true,
  sort_order integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.billing_items (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  billing_year integer not null check (billing_year between 2020 and 2100),
  billing_month integer not null check (billing_month between 1 and 12),
  billing_type text not null default 'monthly' check (billing_type in ('monthly', 'incidental')),
  title text not null default '',
  air_amount integer not null default 0 check (air_amount >= 0),
  sampah_amount integer not null default 0 check (sampah_amount >= 0),
  keamanan_amount integer not null default 0 check (keamanan_amount >= 0),
  other_amount integer not null default 0 check (other_amount >= 0),
  total_amount integer generated always as (air_amount + sampah_amount + keamanan_amount + other_amount) stored,
  water_meter_prev integer check (water_meter_prev is null or water_meter_prev >= 0),
  water_meter_curr integer check (water_meter_curr is null or water_meter_curr >= 0),
  water_usage_m3 integer check (water_usage_m3 is null or water_usage_m3 >= 0),
  status text not null default 'unpaid'
    check (status in ('unpaid', 'pending_verification', 'paid', 'rejected')),
  due_date date,
  notes text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  billing_item_id uuid not null references public.billing_items(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  bank_account_id uuid references public.bank_accounts(id) on delete set null,
  amount_paid integer not null check (amount_paid > 0),
  proof_storage_path text not null,
  transfer_date date not null default current_date,
  sender_name text not null default '',
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'confirmed', 'rejected')),
  receipt_number text unique,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  rejection_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes & Uniqueness
create unique index if not exists idx_billing_unique_monthly_house
  on public.billing_items (house_id, billing_year, billing_month)
  where billing_type = 'monthly';

create index if not exists idx_billing_items_period_status
  on public.billing_items (billing_year desc, billing_month desc, status);
create index if not exists idx_billing_items_house_id
  on public.billing_items (house_id);
create index if not exists idx_billing_items_created_by
  on public.billing_items (created_by);

create index if not exists idx_payments_status
  on public.payments (status, created_at desc);
create index if not exists idx_payments_billing_item_id
  on public.payments (billing_item_id);
create index if not exists idx_payments_house_id
  on public.payments (house_id);
create index if not exists idx_payments_submitted_by
  on public.payments (submitted_by);
create index if not exists idx_payments_bank_account_id
  on public.payments (bank_account_id);
create index if not exists idx_payments_verified_by
  on public.payments (verified_by);

-- Updated-at triggers
drop trigger if exists trg_bank_accounts_updated_at on public.bank_accounts;
create trigger trg_bank_accounts_updated_at
  before update on public.bank_accounts
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_billing_items_updated_at on public.billing_items;
create trigger trg_billing_items_updated_at
  before update on public.billing_items
  for each row execute function app_private.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function app_private.set_updated_at();

-- Enable RLS
alter table public.bank_accounts enable row level security;
alter table public.billing_items enable row level security;
alter table public.payments enable row level security;

-- RLS Policies: bank_accounts
create policy "Bank accounts select active or admin"
  on public.bank_accounts for select
  to authenticated
  using (is_active = true or app_private.is_admin());

create policy "Bank accounts insert admin only"
  on public.bank_accounts for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Bank accounts update admin only"
  on public.bank_accounts for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Bank accounts delete admin only"
  on public.bank_accounts for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: billing_items
create policy "Billing items select own house or admin"
  on public.billing_items for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Billing items insert admin only"
  on public.billing_items for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Billing items update own house pending or admin"
  on public.billing_items for update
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
      status = 'pending_verification'
      and exists (
        select 1 from public.houses h
        where h.id = house_id and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Billing items delete admin only"
  on public.billing_items for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: payments
create policy "Payments select own house or admin"
  on public.payments for select
  to authenticated
  using (
    app_private.is_admin()
    or exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Payments insert own house"
  on public.payments for insert
  to authenticated
  with check (
    submitted_by = (select auth.uid())
    and status = 'pending_verification'
    and exists (
      select 1 from public.houses h
      where h.id = house_id and h.head_of_household_id = (select auth.uid())
    )
  );

create policy "Payments update admin only"
  on public.payments for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Payments delete admin only"
  on public.payments for delete
  to authenticated
  using (app_private.is_admin());

-- Private storage bucket for transfer payment proofs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Payment proofs select own house or admin"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Payment proofs insert own house or admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and h.head_of_household_id = (select auth.uid())
      )
    )
  );

create policy "Payment proofs delete admin only"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'payment-proofs' and app_private.is_admin());

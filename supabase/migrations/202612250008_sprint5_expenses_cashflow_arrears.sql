-- Sprint 5 Schema: Monthly Community Expenses & Transparent Cashflow

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null default 'operasional'
    check (category in ('air', 'sampah', 'keamanan', 'listrik_fasum', 'perbaikan', 'kegiatan', 'operasional', 'lainnya')),
  amount integer not null check (amount > 0),
  description text not null check (char_length(trim(description)) >= 3 and char_length(description) <= 300),
  receipt_image_url text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_expenses_date on public.expenses (expense_date desc);
create index if not exists idx_expenses_created_by on public.expenses (created_by);

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function app_private.set_updated_at();

alter table public.expenses enable row level security;

create policy "Expenses select authenticated for transparency"
  on public.expenses for select
  to authenticated
  using (true);

create policy "Expenses insert admin only"
  on public.expenses for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Expenses update admin only"
  on public.expenses for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Expenses delete admin only"
  on public.expenses for delete
  to authenticated
  using (app_private.is_admin());

-- Convert public.audit_logs to native PostgreSQL monthly RANGE partitioning on occurred_at
-- Includes pre-created monthly partitions (2026-12 through 2028-12), an auto-provision helper,
-- and a DEFAULT partition so inserts can never fail if a future month hasn't been pre-created yet.

-- 1. Create the partitioned replacement table
create table public.audit_logs_partitioned (
  id uuid not null default gen_random_uuid(),
  occurred_at timestamptz(3) not null default clock_timestamp(),
  table_name text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  record_id text not null default '',
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default 'Sistem',
  actor_role text not null default 'system',
  old_data jsonb,
  new_data jsonb,
  primary key (id, occurred_at)
) partition by range (occurred_at);

-- 2. Helper to create a monthly partition on demand (idempotent)
create or replace function app_private.ensure_audit_log_partition(target_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  month_start date := date_trunc('month', target_month)::date;
  month_end date := (date_trunc('month', target_month) + interval '1 month')::date;
  part_name text := format('audit_logs_%s', to_char(month_start, 'YYYY_MM'));
begin
  execute format(
    'create table if not exists public.%I partition of public.audit_logs_partitioned for values from (%L) to (%L)',
    part_name,
    month_start::timestamptz,
    month_end::timestamptz
  );
end;
$$;

revoke all on function app_private.ensure_audit_log_partition(date) from public;

-- 3. Pre-create monthly partitions from 2026-12 through 2028-12 (25 months) + DEFAULT safety partition
do $$
declare
  m date := date '2026-12-01';
begin
  while m <= date '2028-12-01' loop
    perform app_private.ensure_audit_log_partition(m);
    m := (m + interval '1 month')::date;
  end loop;
end;
$$;

create table if not exists public.audit_logs_default
  partition of public.audit_logs_partitioned default;

-- 4. Copy any existing audit rows into the partitioned table
insert into public.audit_logs_partitioned (
  id, occurred_at, table_name, operation, record_id, actor_id, actor_name, actor_role, old_data, new_data
)
select
  id, occurred_at, table_name, operation, record_id, actor_id, actor_name, actor_role, old_data, new_data
from public.audit_logs;

-- 5. Swap tables atomically
drop table public.audit_logs;
alter table public.audit_logs_partitioned rename to audit_logs;

-- Update helper so future calls attach directly to public.audit_logs
create or replace function app_private.ensure_audit_log_partition(target_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  month_start date := date_trunc('month', target_month)::date;
  month_end date := (date_trunc('month', target_month) + interval '1 month')::date;
  part_name text := format('audit_logs_%s', to_char(month_start, 'YYYY_MM'));
begin
  execute format(
    'create table if not exists public.%I partition of public.audit_logs for values from (%L) to (%L)',
    part_name,
    month_start::timestamptz,
    month_end::timestamptz
  );
end;
$$;

revoke all on function app_private.ensure_audit_log_partition(date) from public;

-- 6. Recreate partitioned indexes (automatically propagated to all child partitions)
create index if not exists idx_audit_logs_occurred_at on public.audit_logs (occurred_at desc);
create index if not exists idx_audit_logs_table_occurred on public.audit_logs (table_name, occurred_at desc);
create index if not exists idx_audit_logs_op_occurred on public.audit_logs (operation, occurred_at desc);
create index if not exists idx_audit_logs_actor_id on public.audit_logs (actor_id);

-- 7. Enable RLS on parent and all child partitions (superadmin read-only)
alter table public.audit_logs enable row level security;

create policy "Audit logs select superadmin only"
  on public.audit_logs for select
  to authenticated
  using (app_private.is_superadmin());

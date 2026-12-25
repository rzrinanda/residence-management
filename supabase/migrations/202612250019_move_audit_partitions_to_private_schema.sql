-- Move all audit_logs child partitions into non-exposed app_private schema
-- so PostgREST only exposes the RLS-protected public.audit_logs parent table.

do $$
declare
  part record;
begin
  for part in
    select c.relname
    from pg_inherits i
    join pg_class c on c.oid = i.inhrelid
    join pg_namespace n on n.oid = c.relnamespace
    where i.inhparent = 'public.audit_logs'::regclass
      and n.nspname = 'public'
  loop
    execute format('alter table public.%I enable row level security', part.relname);
    execute format('alter table public.%I set schema app_private', part.relname);
  end loop;
end;
$$;

-- Update partition creation helper so future monthly partitions are created directly in app_private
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
    'create table if not exists app_private.%I partition of public.audit_logs for values from (%L) to (%L)',
    part_name,
    month_start::timestamptz,
    month_end::timestamptz
  );
  execute format('alter table app_private.%I enable row level security', part_name);
end;
$$;

revoke all on function app_private.ensure_audit_log_partition(date) from public;

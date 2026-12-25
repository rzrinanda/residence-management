-- Superadmin role, millisecond-precision automatic audit logs, and superadmin menu enable/disable config

-- 1. Expand profiles.role to support ('user', 'admin', 'superadmin') and promote username 'admin'
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('user', 'admin', 'superadmin'));

alter table public.profiles
  drop constraint if exists profiles_identity_by_role_check;

alter table public.profiles
  add constraint profiles_identity_by_role_check check (
    (role in ('admin', 'superadmin') and username is not null)
    or (role = 'user' and nik is not null)
  );

update public.profiles
set role = 'superadmin'
where lower(username) = 'admin';

-- 2. Update app_private.is_admin() to recognize both admin and superadmin, and add is_superadmin()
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
      and p.role in ('admin', 'superadmin')
      and p.is_active = true
  );
$$;

create or replace function app_private.is_superadmin()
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
      and p.role = 'superadmin'
      and p.is_active = true
  );
$$;

revoke all on function app_private.is_superadmin() from public;
grant execute on function app_private.is_superadmin() to authenticated;

-- 3. Add disabled_menus config column to app_settings (managed by superadmin)
alter table public.app_settings
  add column if not exists disabled_menus jsonb not null default '[]'::jsonb;

-- 4. Immutable Audit Logs table with millisecond-precision wall-clock timestamps
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz(3) not null default clock_timestamp(),
  table_name text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  record_id text not null default '',
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default 'Sistem',
  actor_role text not null default 'system',
  old_data jsonb,
  new_data jsonb
);

create index if not exists idx_audit_logs_occurred_at on public.audit_logs (occurred_at desc);
create index if not exists idx_audit_logs_table_occurred on public.audit_logs (table_name, occurred_at desc);
create index if not exists idx_audit_logs_op_occurred on public.audit_logs (operation, occurred_at desc);
create index if not exists idx_audit_logs_actor_id on public.audit_logs (actor_id);

alter table public.audit_logs enable row level security;

create policy "Audit logs select superadmin only"
  on public.audit_logs for select
  to authenticated
  using (app_private.is_superadmin());

-- 5. Generic trigger function capturing INSERT / UPDATE / DELETE across core tables with clock_timestamp() ms precision
create or replace function app_private.record_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_actor_name text := 'Sistem / Server';
  v_actor_role text := 'system';
  v_record_id text := '';
  v_old jsonb := null;
  v_new jsonb := null;
begin
  v_actor_id := auth.uid();

  if v_actor_id is not null then
    select
      coalesce(nullif(p.full_name, ''), nullif(p.username, ''), nullif(p.nik, ''), v_actor_id::text),
      p.role
    into v_actor_name, v_actor_role
    from public.profiles p
    where p.id = v_actor_id;

    if v_actor_name is null then
      v_actor_name := v_actor_id::text;
      v_actor_role := 'authenticated';
    end if;
  end if;

  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_record_id := coalesce(v_new ->> 'id', v_new ->> 'user_id', '');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    if v_old = v_new then
      return new;
    end if;
    v_record_id := coalesce(v_new ->> 'id', v_new ->> 'user_id', v_old ->> 'id', '');
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old);
    v_record_id := coalesce(v_old ->> 'id', v_old ->> 'user_id', '');
  end if;

  insert into public.audit_logs (
    occurred_at,
    table_name,
    operation,
    record_id,
    actor_id,
    actor_name,
    actor_role,
    old_data,
    new_data
  ) values (
    clock_timestamp(),
    tg_table_name,
    tg_op,
    v_record_id,
    v_actor_id,
    v_actor_name,
    v_actor_role,
    v_old,
    v_new
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function app_private.record_audit_log() from public;

-- Attach audit triggers to all 20 core transactional tables
do $$
declare
  t text;
  audited_tables text[] := array[
    'app_settings',
    'houses',
    'profiles',
    'house_users',
    'registration_requests',
    'house_status_requests',
    'household_members',
    'resident_documents',
    'announcements',
    'committee_profile',
    'committee_members',
    'bank_accounts',
    'billing_items',
    'payments',
    'billing_reminders',
    'expenses',
    'tasks',
    'task_responses',
    'logistics_items',
    'logistics_loans'
  ];
begin
  foreach t in array audited_tables loop
    execute format('drop trigger if exists trg_audit_%I on public.%I', t, t);
    execute format(
      'create trigger trg_audit_%I after insert or update or delete on public.%I for each row execute function app_private.record_audit_log()',
      t,
      t
    );
  end loop;
end;
$$;

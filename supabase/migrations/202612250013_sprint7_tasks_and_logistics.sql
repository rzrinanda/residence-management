-- Sprint 7: Resident Agreement Tasks (tasks, task_responses) and Complex Logistics Lending (logistics_items, logistics_loans)

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null default 'kesepakatan'
    check (category in ('kesepakatan', 'aturan', 'kegiatan', 'anggaran')),
  due_date date,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_status_created on public.tasks (status, created_at desc);
create index if not exists idx_tasks_created_by on public.tasks (created_by);

create table if not exists public.task_responses (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  responded_by uuid references public.profiles(id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected')),
  note text not null default '',
  responded_at timestamptz not null default now(),
  unique (task_id, house_id)
);

create index if not exists idx_task_responses_task_decision on public.task_responses (task_id, decision);
create index if not exists idx_task_responses_house_id on public.task_responses (house_id);
create index if not exists idx_task_responses_responded_by on public.task_responses (responded_by);

create table if not exists public.logistics_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'umum'
    check (category in ('tenda', 'kursi_meja', 'sound_system', 'peralatan_kerja', 'umum')),
  description text not null default '',
  total_quantity integer not null default 1 check (total_quantity >= 0),
  available_quantity integer not null default 1 check (available_quantity >= 0),
  condition text not null default 'baik'
    check (condition in ('baik', 'perlu_perbaikan', 'rusak')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (available_quantity <= total_quantity)
);

create index if not exists idx_logistics_items_active_name on public.logistics_items (is_active, name);
create index if not exists idx_logistics_items_created_by on public.logistics_items (created_by);

create table if not exists public.logistics_loans (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.logistics_items(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  quantity integer not null default 1 check (quantity >= 1),
  borrow_date date not null,
  return_date date not null,
  purpose text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'returned', 'cancelled')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  check (return_date >= borrow_date)
);

create index if not exists idx_logistics_loans_status_created on public.logistics_loans (status, created_at desc);
create index if not exists idx_logistics_loans_item_id on public.logistics_loans (item_id);
create index if not exists idx_logistics_loans_house_id on public.logistics_loans (house_id);
create index if not exists idx_logistics_loans_requested_by on public.logistics_loans (requested_by);
create index if not exists idx_logistics_loans_reviewed_by on public.logistics_loans (reviewed_by);

-- Enable Row Level Security
alter table public.tasks enable row level security;
alter table public.task_responses enable row level security;
alter table public.logistics_items enable row level security;
alter table public.logistics_loans enable row level security;

-- RLS Policies: tasks
create policy "Tasks select authenticated"
  on public.tasks for select
  to authenticated
  using (true);

create policy "Tasks insert admin only"
  on public.tasks for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Tasks update admin only"
  on public.tasks for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Tasks delete admin only"
  on public.tasks for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: task_responses
create policy "Task responses select own house or admin"
  on public.task_responses for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

create policy "Task responses insert own house on open task"
  on public.task_responses for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (
      responded_by = (select auth.uid())
      and app_private.is_house_member(house_id)
      and exists (
        select 1 from public.tasks t
        where t.id = task_id and t.status = 'open'
      )
    )
  );

create policy "Task responses update own house on open task"
  on public.task_responses for update
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id))
  with check (
    app_private.is_admin()
    or (
      responded_by = (select auth.uid())
      and app_private.is_house_member(house_id)
      and exists (
        select 1 from public.tasks t
        where t.id = task_id and t.status = 'open'
      )
    )
  );

create policy "Task responses delete admin only"
  on public.task_responses for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: logistics_items
create policy "Logistics items select authenticated"
  on public.logistics_items for select
  to authenticated
  using (true);

create policy "Logistics items insert admin only"
  on public.logistics_items for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Logistics items update admin only"
  on public.logistics_items for update
  to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

create policy "Logistics items delete admin only"
  on public.logistics_items for delete
  to authenticated
  using (app_private.is_admin());

-- RLS Policies: logistics_loans
create policy "Logistics loans select own house or admin"
  on public.logistics_loans for select
  to authenticated
  using (app_private.is_admin() or app_private.is_house_member(house_id));

create policy "Logistics loans insert own house pending"
  on public.logistics_loans for insert
  to authenticated
  with check (
    app_private.is_admin()
    or (
      requested_by = (select auth.uid())
      and status = 'pending'
      and app_private.is_house_member(house_id)
    )
  );

create policy "Logistics loans update own pending cancel or admin"
  on public.logistics_loans for update
  to authenticated
  using (
    app_private.is_admin()
    or (app_private.is_house_member(house_id) and status = 'pending')
  )
  with check (
    app_private.is_admin()
    or (app_private.is_house_member(house_id) and status = 'cancelled')
  );

create policy "Logistics loans delete admin only"
  on public.logistics_loans for delete
  to authenticated
  using (app_private.is_admin());

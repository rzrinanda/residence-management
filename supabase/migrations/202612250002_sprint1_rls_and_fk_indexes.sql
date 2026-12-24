-- Sprint 1 Polish: Eliminate multiple permissive policies on profiles & add covering FK indexes

drop policy if exists "Admins can manage profiles" on public.profiles;
drop policy if exists "Users can read own profile or admin reads all" on public.profiles;
drop policy if exists "Users can update own non-role fields" on public.profiles;

create policy "Profiles select own or admin"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or app_private.is_admin());

create policy "Profiles insert admin only"
  on public.profiles for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Profiles update own non-role or admin"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id or app_private.is_admin())
  with check (
    app_private.is_admin()
    or ((select auth.uid()) = id and role = 'user')
  );

create policy "Profiles delete admin only"
  on public.profiles for delete
  to authenticated
  using (app_private.is_admin());

create index if not exists idx_registration_requests_approved_by
  on public.registration_requests (approved_by);

create index if not exists idx_house_status_requests_reviewed_by
  on public.house_status_requests (reviewed_by);

-- Allow all verified house members (head + promoted member) to submit house status requests
-- and access their house's private documents and payment proofs in storage.

drop policy if exists "Users can read own house status requests or admin reads all" on public.house_status_requests;
create policy "Users can read own house status requests or admin reads all"
  on public.house_status_requests for select
  to authenticated
  using (
    app_private.is_admin()
    or requested_by = (select auth.uid())
    or app_private.is_house_member(house_id)
  );

drop policy if exists "Users can submit status request for own house" on public.house_status_requests;
create policy "Users can submit status request for own house"
  on public.house_status_requests for insert
  to authenticated
  with check (
    requested_by = (select auth.uid())
    and app_private.is_house_member(house_id)
  );

-- Storage RLS: resident-documents
drop policy if exists "Private docs select own house or admin" on storage.objects;
create policy "Private docs select own house or admin"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and app_private.is_house_member(h.id)
      )
    )
  );

drop policy if exists "Private docs insert own house or admin" on storage.objects;
create policy "Private docs insert own house or admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and app_private.is_house_member(h.id)
      )
    )
  );

drop policy if exists "Private docs update own house or admin" on storage.objects;
create policy "Private docs update own house or admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and app_private.is_house_member(h.id)
      )
    )
  )
  with check (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and app_private.is_house_member(h.id)
      )
    )
  );

drop policy if exists "Private docs delete own house or admin" on storage.objects;
create policy "Private docs delete own house or admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resident-documents'
    and (
      app_private.is_admin()
      or exists (
        select 1 from public.houses h
        where h.id::text = (storage.foldername(name))[1]
          and app_private.is_house_member(h.id)
      )
    )
  );

-- Storage RLS: payment-proofs
drop policy if exists "Payment proofs select own house or admin" on storage.objects;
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
          and app_private.is_house_member(h.id)
      )
    )
  );

drop policy if exists "Payment proofs insert own house or admin" on storage.objects;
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
          and app_private.is_house_member(h.id)
      )
    )
  );

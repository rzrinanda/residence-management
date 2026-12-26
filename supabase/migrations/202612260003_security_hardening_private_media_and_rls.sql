-- Security Audit Hardening Migration:
-- 1. Create private-media bucket (public = false) for all internal residence media
-- 2. Remove broad authenticated SELECT/list policy on public-media (keep public-media strictly for pre-login branding)
-- 3. Harden payments INSERT RLS & trigger (enforce house ownership of billing_item, exact amount, null receipt/verifier, path prefix)
-- 4. Harden profiles UPDATE trigger (lock avatar approval columns against non-admin PostgREST tampering)
-- 5. Harden resident_documents INSERT/UPDATE RLS (enforce house_id storage_path prefix and null verifier)
-- 6. Harden app_settings UPDATE trigger (lock superadmin-only branding, theme, and complex_name columns)
-- 7. Add one-time activation_token_hash and activation_expires_at to registration_requests

-- 1. Private storage bucket for all internal media (avatars, expenses, announcements, tasks, logistics, committee)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'private-media',
  'private-media',
  false,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];

-- Only admins via JWT or server-side service_role may access private-media directly;
-- residents always receive streamed media through authenticated /api/media endpoint.
drop policy if exists "Private media select admin only" on storage.objects;
create policy "Private media select admin only"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'private-media' and app_private.is_admin());

drop policy if exists "Private media insert admin only" on storage.objects;
create policy "Private media insert admin only"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'private-media' and app_private.is_admin());

drop policy if exists "Private media update admin only" on storage.objects;
create policy "Private media update admin only"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'private-media' and app_private.is_admin())
  with check (bucket_id = 'private-media' and app_private.is_admin());

drop policy if exists "Private media delete admin only" on storage.objects;
create policy "Private media delete admin only"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'private-media' and app_private.is_admin());

-- 2. Prevent authenticated residents from listing all files in public-media via Storage API
drop policy if exists "Public media readable by authenticated" on storage.objects;

-- 3. Harden payments INSERT RLS & BEFORE INSERT trigger
drop policy if exists "Payments insert own house" on public.payments;
create policy "Payments insert own house"
  on public.payments for insert
  to authenticated
  with check (
    submitted_by = (select auth.uid())
    and status = 'pending_verification'
    and receipt_number is null
    and verified_by is null
    and verified_at is null
    and proof_storage_path like (house_id::text || '/%')
    and app_private.is_house_member(house_id)
    and exists (
      select 1
      from public.billing_items b
      where b.id = billing_item_id
        and b.house_id = house_id
        and b.status in ('unpaid', 'rejected')
        and b.total_amount = amount_paid
    )
  );

-- 4. Harden profiles UPDATE trigger to protect avatar moderation columns from non-admin direct PATCH
create or replace function app_private.guard_profiles_resident_update()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  if auth.uid() is null or app_private.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.nik is distinct from old.nik
     or new.username is distinct from old.username
     or new.is_active is distinct from old.is_active
     or new.avatar_url is distinct from old.avatar_url
     or new.pending_avatar_url is distinct from old.pending_avatar_url
     or new.avatar_status is distinct from old.avatar_status
     or new.avatar_rejection_reason is distinct from old.avatar_rejection_reason
     or new.avatar_reviewed_by is distinct from old.avatar_reviewed_by
     or new.avatar_reviewed_at is distinct from old.avatar_reviewed_at then
    raise exception 'Warga tidak diizinkan mengubah role, NIK, username, status aktif, atau status persetujuan foto.';
  end if;

  return new;
end;
$$;

-- 5. Harden resident_documents INSERT and UPDATE policies to enforce house_id path prefix and null verifier
alter policy "Resident documents insert own house or admin" on public.resident_documents
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and app_private.is_house_member(house_id)
      and storage_path like (house_id::text || '/%')
      and verification_status = 'pending'
      and verified_by is null
      and verified_at is null
    )
  );

alter policy "Resident documents update own house or admin" on public.resident_documents
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and app_private.is_house_member(house_id)
      and storage_path like (house_id::text || '/%')
      and verification_status = 'pending'
      and verified_by is null
      and verified_at is null
    )
  );

-- 6. Harden app_settings UPDATE trigger so regular admins cannot alter superadmin-only branding/theme/complex_name
create or replace function app_private.guard_app_settings_disabled_menus()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  if auth.uid() is null or app_private.is_superadmin() then
    return new;
  end if;

  if new.disabled_menus is distinct from old.disabled_menus
     or new.custom_logo_url is distinct from old.custom_logo_url
     or new.login_bg_url is distinct from old.login_bg_url
     or new.theme_preset is distinct from old.theme_preset
     or new.complex_name is distinct from old.complex_name then
    raise exception 'Hanya Superadmin yang dapat mengubah konfigurasi menu, branding, tema, atau nama komplek.';
  end if;

  return new;
end;
$$;

-- 7. Add one-time activation token hash and expiry to registration_requests
alter table public.registration_requests
  add column if not exists activation_token_hash text,
  add column if not exists activation_expires_at timestamptz;

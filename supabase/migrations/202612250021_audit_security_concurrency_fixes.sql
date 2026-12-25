-- Security and Concurrency Hardening Migration (Audit Fixes)
-- 1. Prevent residents from tampering with billing_items amounts/metadata via direct PostgREST PATCH
-- 2. Prevent duplicate active payments per billing item under concurrent submissions
-- 3. Tighten resident_documents INSERT RLS so residents cannot self-mark documents as verified
-- 4. Prevent residents from modifying sensitive profile columns (role, nik, username, is_active)

-- 1. Trigger on billing_items: non-admins may only transition status from unpaid/rejected to pending_verification
create or replace function app_private.guard_billing_items_resident_update()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  if app_private.is_admin() then
    return new;
  end if;

  -- Non-admins cannot alter any column other than status and updated_at
  if new.house_id is distinct from old.house_id
     or new.billing_year is distinct from old.billing_year
     or new.billing_month is distinct from old.billing_month
     or new.billing_type is distinct from old.billing_type
     or new.title is distinct from old.title
     or new.air_amount is distinct from old.air_amount
     or new.sampah_amount is distinct from old.sampah_amount
     or new.keamanan_amount is distinct from old.keamanan_amount
     or new.other_amount is distinct from old.other_amount
     or new.water_meter_prev is distinct from old.water_meter_prev
     or new.water_meter_curr is distinct from old.water_meter_curr
     or new.water_usage_m3 is distinct from old.water_usage_m3
     or new.due_date is distinct from old.due_date
     or new.notes is distinct from old.notes
     or new.created_by is distinct from old.created_by then
    raise exception 'Warga tidak diizinkan mengubah nominal atau rincian tagihan.';
  end if;

  if old.status not in ('unpaid', 'rejected') or new.status <> 'pending_verification' then
    raise exception 'Transisi status tagihan tidak diizinkan.';
  end if;

  return new;
end;
$$;

create or replace trigger trg_guard_billing_items_resident_update
  before update on public.billing_items
  for each row execute function app_private.guard_billing_items_resident_update();

-- 2. Partial unique index preventing duplicate active payments per billing_item_id
create unique index if not exists idx_payments_one_active_per_bill
  on public.payments (billing_item_id)
  where status in ('pending_verification', 'confirmed');

-- 3. Tighten resident_documents INSERT RLS so residents must insert as pending with null verifier
alter policy "Resident documents insert own house or admin" on public.resident_documents
  with check (
    app_private.is_admin()
    or (
      uploaded_by = (select auth.uid())
      and app_private.is_house_member(house_id)
      and verification_status = 'pending'
      and verified_by is null
      and verified_at is null
    )
  );

-- 4. Trigger on profiles: non-admins cannot alter role, nik, username, or is_active
create or replace function app_private.guard_profiles_resident_update()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  if app_private.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.nik is distinct from old.nik
     or new.username is distinct from old.username
     or new.is_active is distinct from old.is_active then
    raise exception 'Warga tidak diizinkan mengubah role, NIK, username, atau status aktif akun.';
  end if;

  return new;
end;
$$;

create or replace trigger trg_guard_profiles_resident_update
  before update on public.profiles
  for each row execute function app_private.guard_profiles_resident_update();

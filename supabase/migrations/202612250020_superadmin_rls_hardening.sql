-- Superadmin RLS & Privilege-Escalation Hardening
-- 1. Prevent regular admins (non-superadmin JWTs) from promoting themselves or others to superadmin,
--    or modifying/deleting superadmin profiles directly via PostgREST.
-- 2. Prevent regular admins from altering app_settings.disabled_menus directly via PostgREST.

create or replace function app_private.guard_profiles_superadmin_changes()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  -- Allow server-side service_role operations (auth.uid() is null) and superadmins
  if auth.uid() is null or app_private.is_superadmin() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'superadmin' then
      raise exception 'Hanya Superadmin yang dapat membuat akun Superadmin.';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.role = 'superadmin' or new.role = 'superadmin' then
      raise exception 'Hanya Superadmin yang dapat mengubah akun atau peran Superadmin.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.role = 'superadmin' then
      raise exception 'Hanya Superadmin yang dapat menghapus akun Superadmin.';
    end if;
    return old;
  end if;

  return new;
end;
$$;

create or replace trigger trg_guard_profiles_superadmin_changes
  before insert or update or delete on public.profiles
  for each row execute function app_private.guard_profiles_superadmin_changes();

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

  if new.disabled_menus is distinct from old.disabled_menus then
    raise exception 'Hanya Superadmin yang dapat mengubah konfigurasi aktif/nonaktif menu.';
  end if;

  return new;
end;
$$;

create or replace trigger trg_guard_app_settings_disabled_menus
  before update on public.app_settings
  for each row execute function app_private.guard_app_settings_disabled_menus();

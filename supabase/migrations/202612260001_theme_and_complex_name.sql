-- Add Superadmin-configurable theme palette preset and complex display name to app_settings
alter table public.app_settings
  add column if not exists theme_preset text not null default 'forest-cream',
  add column if not exists complex_name text not null default 'GVUB LCS';

alter table public.app_settings
  drop constraint if exists app_settings_theme_preset_check;

alter table public.app_settings
  add constraint app_settings_theme_preset_check
  check (
    theme_preset in (
      'forest-cream',
      'ocean-slate',
      'warm-terracotta',
      'teal-emerald',
      'royal-indigo'
    )
  );

alter table public.app_settings
  drop constraint if exists app_settings_complex_name_check;

alter table public.app_settings
  add constraint app_settings_complex_name_check
  check (char_length(btrim(complex_name)) between 2 and 60);

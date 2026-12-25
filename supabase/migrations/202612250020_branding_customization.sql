-- Allow Superadmin to customize header/login logo and login page background image
alter table public.app_settings
  add column if not exists custom_logo_url text,
  add column if not exists login_bg_url text;

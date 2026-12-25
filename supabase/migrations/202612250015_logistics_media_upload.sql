-- Add image_url and optional video_url columns to public.logistics_items
alter table public.logistics_items
  add column if not exists image_url text,
  add column if not exists video_url text;

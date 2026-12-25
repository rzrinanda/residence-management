-- Add optional image_url and video_url columns to public.tasks for agreement attachments
alter table public.tasks
  add column if not exists image_url text,
  add column if not exists video_url text;

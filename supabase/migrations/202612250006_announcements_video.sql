-- Allow optional video attachments (MP4/WebM up to 20 MB) on announcements

alter table public.announcements
  add column if not exists video_url text;

update storage.buckets
set
  file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
where id = 'public-media';

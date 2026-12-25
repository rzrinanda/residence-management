-- Add customizable WhatsApp reminder template to app_settings and reminder delivery log table

alter table public.app_settings
  add column if not exists whatsapp_reminder_template text not null default
    E'Halo Bapak/Ibu {nama} (Unit {unit}),\n\nMengingatkan tagihan iuran Perumahan GVUB LCS periode {periode} sebesar {total}.\nRincian: Air {air}, Sampah {sampah}, Keamanan {keamanan}.\nJatuh tempo: {jatuh_tempo}.\n\nRekening tujuan: {rekening}\nUnggah bukti transfer di portal warga: {link_bayar}\n\nTerima kasih.';

create table if not exists public.billing_reminders (
  id uuid primary key default gen_random_uuid(),
  billing_item_id uuid not null references public.billing_items(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  recipient_user_id uuid references public.profiles(id) on delete set null,
  recipient_name text not null default '',
  recipient_phone text not null,
  sent_by uuid references public.profiles(id) on delete set null,
  sent_by_name text not null default '',
  channel text not null default 'whatsapp_click_to_chat'
    check (channel in ('whatsapp_click_to_chat', 'whatsapp_api')),
  message_preview text not null default '',
  sent_at timestamptz not null default now()
);

create index if not exists idx_billing_reminders_bill_sent
  on public.billing_reminders (billing_item_id, sent_at desc);
create index if not exists idx_billing_reminders_house_sent
  on public.billing_reminders (house_id, sent_at desc);
create index if not exists idx_billing_reminders_recipient
  on public.billing_reminders (recipient_user_id);
create index if not exists idx_billing_reminders_sent_by
  on public.billing_reminders (sent_by);

alter table public.billing_reminders enable row level security;

create policy "Billing reminders select admin only"
  on public.billing_reminders for select
  to authenticated
  using (app_private.is_admin());

create policy "Billing reminders insert admin only"
  on public.billing_reminders for insert
  to authenticated
  with check (app_private.is_admin());

create policy "Billing reminders delete admin only"
  on public.billing_reminders for delete
  to authenticated
  using (app_private.is_admin());

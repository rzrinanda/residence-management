-- Upgrade payments.transfer_date from date to timestamptz to store hour and minute precision (WIB)
alter table public.payments
  alter column transfer_date drop default;

alter table public.payments
  alter column transfer_date type timestamptz
  using (transfer_date::timestamp at time zone 'Asia/Jakarta');

alter table public.payments
  alter column transfer_date set default now();

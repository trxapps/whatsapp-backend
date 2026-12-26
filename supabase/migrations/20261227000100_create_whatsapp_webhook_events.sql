create table if not exists public.whatsapp_webhook_events (
  id bigint generated always as identity primary key,
  event_hash text not null unique,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

create index if not exists whatsapp_webhook_events_received_at_idx
  on public.whatsapp_webhook_events (received_at desc);

alter table public.whatsapp_webhook_events enable row level security;

-- No anon/authenticated policies are created. Only the server-side secret key
-- used by whatsapp-webhook can write webhook events.

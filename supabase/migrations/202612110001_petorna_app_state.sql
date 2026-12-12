-- Petorna server state storage.
-- The application connects with SUPABASE_DB_URL from the server only.
-- This custom schema is intentionally not exposed through the Supabase Data API.

create schema if not exists petorna;

revoke all on schema petorna from public, anon, authenticated;
grant usage on schema petorna to postgres;

create table if not exists petorna.app_state (
  id smallint primary key check (id = 1),
  data jsonb,
  updated_at timestamptz not null default now()
);

alter table petorna.app_state enable row level security;
revoke all on table petorna.app_state from public, anon, authenticated;
grant select, insert, update, delete on table petorna.app_state to postgres;

insert into petorna.app_state (id, data)
values (1, null)
on conflict (id) do nothing;

comment on table petorna.app_state is
  'Private Petorna application state. Accessed only by the server through the PostgreSQL connection pooler.';

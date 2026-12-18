-- ============================================================
-- Digit Socialz — customer support system (idempotent)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run.
--
-- Support agents are created by admin in /ds-control. Each gets a
-- Support ID (SUP-001, SUP-002, ...) from the sequence below and a
-- one-time temporary password (shown once to admin, never stored in
-- plain text — only a PBKDF2 hash + salt). Agents sign in at the
-- standalone /ds-support page; they can see tickets and read-only
-- order/VTU status, never delivery credentials, wallet liability,
-- revenue or product/stock editing.
--
-- The app works BEFORE this file is run: admin/support pages show a
-- "run supabase/support.sql" setup-pending note, the customer
-- support form points people to WhatsApp, and nothing else breaks.
-- ============================================================

create sequence if not exists public.support_agent_seq start with 1;

create table if not exists public.support_agents (
  id text primary key
    default ('SUP-' || lpad(nextval('public.support_agent_seq')::text, 3, '0')),
  name text not null,
  email text not null,
  password_hash text not null,
  password_salt text not null,
  must_change_password boolean not null default true,
  totp_secret text,
  active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists support_agents_email_idx
  on public.support_agents (lower(email));

create table if not exists public.support_tickets (
  ref text primary key,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null default '',
  user_id text,
  order_ref text not null default '',
  subject text not null,
  status text not null default 'new'
    check (status in ('new','open','waiting','resolved')),
  assigned_agent_id text references public.support_agents(id) on delete set null,
  escalated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
-- Unread/read receipts (added later; safe to re-run this file).
alter table public.support_tickets
  add column if not exists customer_last_read_at timestamptz,
  add column if not exists agent_last_read_at timestamptz;

create index if not exists support_tickets_status_idx
  on public.support_tickets (status, last_message_at desc);
create index if not exists support_tickets_email_idx
  on public.support_tickets (lower(customer_email), created_at desc);
create index if not exists support_tickets_agent_idx
  on public.support_tickets (assigned_agent_id, status);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_ref text not null references public.support_tickets(ref) on delete cascade,
  sender_type text not null check (sender_type in ('customer','agent','admin','system')),
  sender_name text not null default '',
  agent_id text,
  body text not null,
  internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket_idx
  on public.support_messages (ticket_ref, created_at asc);

create table if not exists public.support_audit (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor text not null,          -- SUP-001 / admin / customer
  action text not null,
  ticket_ref text not null default '',
  details text not null default ''
);
create index if not exists support_audit_created_idx
  on public.support_audit (created_at desc);

-- Service-role only: RLS on with NO policies means anon/authenticated
-- keys can neither read nor write; the server-side service key
-- (which bypasses RLS) is the only path in or out.
alter table public.support_agents enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_audit enable row level security;

revoke all on public.support_agents, public.support_tickets,
  public.support_messages, public.support_audit from anon, authenticated;
grant all on public.support_agents, public.support_tickets,
  public.support_messages, public.support_audit to service_role;
grant usage, select on sequence public.support_agent_seq to service_role;

-- ============================================================
-- Telegram support bot (added later; safe to re-run this file).
-- One bot, many agents: each agent self-links their Telegram
-- from the support desk with a one-time code. Bot notification
-- messages are mapped to tickets so replying to a notification
-- in Telegram posts the reply onto that ticket.
-- ============================================================
alter table public.support_agents
  add column if not exists telegram_chat_id text,
  add column if not exists telegram_username text,
  add column if not exists telegram_link_code text,
  add column if not exists telegram_link_code_expires_at timestamptz;
create unique index if not exists support_agents_telegram_chat_idx
  on public.support_agents (telegram_chat_id)
  where telegram_chat_id is not null;
create unique index if not exists support_agents_telegram_link_code_idx
  on public.support_agents (telegram_link_code)
  where telegram_link_code is not null;

create table if not exists public.support_telegram_messages (
  chat_id text not null,
  message_id bigint not null,
  ticket_ref text not null references public.support_tickets(ref) on delete cascade,
  agent_id text not null,
  created_at timestamptz not null default now(),
  primary key (chat_id, message_id)
);
create index if not exists support_telegram_messages_ticket_idx
  on public.support_telegram_messages (ticket_ref, created_at desc);
alter table public.support_telegram_messages enable row level security;
revoke all on public.support_telegram_messages from anon, authenticated;
grant all on public.support_telegram_messages to service_role;

-- ============================================================
-- Fair support routing (added later; safe to re-run this file).
-- Salaried agents share work fairly: least current load first,
-- then fewest recent/total assignments, then longest since last
-- assignment. Offline agents receive no new tickets. Tickets
-- awaiting an agent reply for 15 minutes escalate/reassign on
-- the next ticket/desk/Telegram activity (opportunistic sweep,
-- no cron dependency).
-- ============================================================
alter table public.support_agents
  add column if not exists is_online boolean not null default true,
  add column if not exists last_assigned_at timestamptz,
  add column if not exists availability_updated_at timestamptz;
alter table public.support_tickets
  add column if not exists assigned_at timestamptz,
  add column if not exists awaiting_agent_since timestamptz,
  add column if not exists escalated_at timestamptz,
  add column if not exists escalation_notified_at timestamptz;
create index if not exists support_tickets_awaiting_idx
  on public.support_tickets (awaiting_agent_since)
  where awaiting_agent_since is not null and status <> 'resolved';
create index if not exists support_agents_online_idx
  on public.support_agents (active, is_online, last_assigned_at);

-- ============================================================
-- Phase 3 (added later; safe to re-run this file).
-- session_version: admin "Force logout" bumps it, which kills
-- every agent session + trusted-device cookie at once.
-- support_telegram_updates: webhook dedupe — a Telegram retry
-- of the same update_id is ignored instead of double-posting.
-- (Telegram sign-in codes need no new columns: the code hash
-- rides in telegram_link_code with a "login:" prefix.)
-- ============================================================
alter table public.support_agents
  add column if not exists session_version integer not null default 0;

create table if not exists public.support_telegram_updates (
  update_id bigint primary key,
  created_at timestamptz not null default now()
);
create index if not exists support_telegram_updates_created_idx
  on public.support_telegram_updates (created_at desc);
alter table public.support_telegram_updates enable row level security;
revoke all on public.support_telegram_updates from anon, authenticated;
grant all on public.support_telegram_updates to service_role;

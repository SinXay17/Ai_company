-- TEST PROJECT ONLY: ai-company-test.
-- Creates a minimal fixture schema for the scheduler, not the production schema.
-- Run only in an empty test project. Existing tables cause the transaction to fail.
begin;

create table public.class_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  subject text not null,
  location text,
  start_time time not null,
  end_time time,
  created_at timestamptz not null default now(),
  check (end_time is null or end_time > start_time)
);

create table public.class_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  action text not null check (action in ('cancel', 'move')),
  original_date date not null,
  new_date date,
  created_at timestamptz not null default now()
);

create table public.class_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_date date not null default ((now() at time zone 'Asia/Vientiane')::date),
  kind text not null default 'note' check (kind in ('cancel', 'homework', 'note')),
  content text,
  created_at timestamptz not null default now()
);

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent text not null,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.class_schedule (user_id, day_of_week, start_time);
create index on public.class_overrides (user_id, original_date);
create index on public.class_notes (user_id, note_date);
create index on public.inbox (user_id, agent, created_at desc);

commit;

create table if not exists public.class_reminder_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reminder_time time not null default time '06:00',
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint class_reminder_settings_minute_precision check (extract(second from reminder_time) = 0)
);

alter table public.class_reminder_settings enable row level security;

create policy "Users manage their own class reminder setting"
  on public.class_reminder_settings for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.class_reminder_settings to authenticated;
grant select on public.class_reminder_settings to service_role;

create table if not exists public.class_reminder_deliveries (
  user_id uuid not null references auth.users (id) on delete cascade,
  reminder_date date not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, reminder_date)
);

alter table public.class_reminder_deliveries enable row level security;
grant select, insert, delete on public.class_reminder_deliveries to service_role;

-- Serialize deliveries for each user and Laos calendar date.
create or replace function public.deliver_class_schedule_report(
  p_user_id uuid, p_date text, p_body text
) returns text
language plpgsql
set search_path = public
as $$
declare
  daily_title text := 'ຕາຕະລາງຮຽນ ' || p_date;
  last_body text;
  has_previous boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_date, 0));
  select body into last_body
  from public.inbox
  where user_id = p_user_id and agent = 'class-agent'
    and title in (daily_title, 'ປ່ຽນແປງ ' || daily_title)
  order by created_at desc, id desc limit 1;
  has_previous := found;
  if has_previous and last_body is not distinct from p_body then
    return 'skipped';
  end if;
  insert into public.inbox(user_id, agent, title, body)
  values (p_user_id, 'class-agent',
    case when has_previous then 'ປ່ຽນແປງ ' || daily_title else daily_title end, p_body);
  return 'sent';
end;
$$;

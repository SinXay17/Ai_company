-- TEST PROJECT ONLY: ai-company-test. Run after the initial scheduler test.
-- Replace test_user and choose 'move' or 'cancel'. Run one scenario at a time.
begin;

do $$
declare
  test_user uuid := '00000000-0000-0000-0000-000000000000';
  test_action text := 'move';
  today date := (now() at time zone 'Asia/Vientiane')::date;
begin
  if test_user = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Replace test_user with the test project user ID first';
  end if;
  if test_action not in ('move', 'cancel') then
    raise exception 'test_action must be move or cancel';
  end if;
  if not exists (
    select 1 from public.class_schedule
    where user_id = test_user and subject = 'Test Math'
      and day_of_week = extract(isodow from today)::smallint
  ) then
    raise exception 'Today’s Test Math schedule was not found; check the seed date';
  end if;

  insert into public.class_overrides
    (user_id, subject, action, original_date, new_date)
  values
    (test_user, 'Test Math', test_action, today,
     case when test_action = 'move' then today + 1 else null end);
end;
$$;

commit;

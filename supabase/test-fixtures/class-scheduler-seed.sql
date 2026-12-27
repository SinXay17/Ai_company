-- TEST PROJECT ONLY: ai-company-test.
-- Replace the UUID below with the ID of a user created in this test project.
-- The placeholder deliberately stops execution.
begin;

do $$
declare
  test_user uuid := '00000000-0000-0000-0000-000000000000';
  today date := (now() at time zone 'Asia/Vientiane')::date;
begin
  if test_user = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Replace test_user with the test project user ID first';
  end if;
  if not exists (select 1 from auth.users where id = test_user) then
    raise exception 'Test user does not exist in this project';
  end if;
  if exists (select 1 from public.class_schedule where user_id = test_user) then
    raise exception 'Test user already has a schedule; seed was not inserted';
  end if;

  insert into public.class_schedule
    (user_id, day_of_week, subject, location, start_time, end_time)
  values
    (test_user, extract(isodow from today)::smallint, 'Test Math', 'Room A', '08:00', '09:00'),
    (test_user, extract(isodow from today + 1)::smallint, 'Test English', 'Room B', '10:00', '11:00');

  insert into public.class_notes (user_id, note_date, kind, content)
  values (test_user, today, 'homework', 'Test exercises 1–5');
end;
$$;

commit;

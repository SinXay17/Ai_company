-- Run manually after deploying the function in preview mode.
-- Requires pg_cron, pg_net and Vault. Vault entries are described in README.md.
do $$
declare
  current_job_id bigint;
  job_command text := $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'class_project_url')
      || '/functions/v1/class-scheduler',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'class_service_role_jwt')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$;
begin
  select jobid into current_job_id
  from cron.job
  where jobname = 'class-scheduler-five-minutes';

  if current_job_id is null then
    perform cron.schedule('class-scheduler-five-minutes', '*/5 * * * *', job_command);
  else
    perform cron.alter_job(current_job_id, schedule := '*/5 * * * *', command := job_command, active := true);
  end if;
end;
$$;

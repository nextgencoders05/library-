-- Enable Cron, pg_net and Vault in the project first.
-- Create Vault secrets project_url and library_mail_token before running.
select cron.schedule('library-mail-dispatch', '* * * * *', $job$
select net.http_post(
 url := (select decrypted_secret from vault.decrypted_secrets where name='project_url') || '/functions/v1/mail',
 headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
   (select decrypted_secret from vault.decrypted_secrets where name='library_mail_token')),
 body := '{}'::jsonb,timeout_milliseconds := 55000);
$job$);

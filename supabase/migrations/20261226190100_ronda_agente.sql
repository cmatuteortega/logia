-- The agent's round, every ten minutes. It needs two Vault secrets, set once per project:
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/agente', 'agente_url');
--   select vault.create_secret('<same value as AGENTE_SECRETO>', 'agente_secreto');
-- Until both exist the round does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('ronda-agente', '*/10 * * * *', $$
  select net.http_post(
    url := u.decrypted_secret,
    headers := jsonb_build_object('content-type', 'application/json', 'x-agente-secreto', s.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  from vault.decrypted_secrets u, vault.decrypted_secrets s
  where u.name = 'agente_url' and s.name = 'agente_secreto'
$$);

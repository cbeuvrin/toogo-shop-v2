-- Tarea diaria del seguimiento de tiendas inactivas: 10:00 de México (16:00 UTC).
-- Usa la misma cabecera secreta (x-cron-secret) que la tarea de suscripciones,
-- copiada aquí sin escribirla en este archivo.
select cron.schedule(
  'store-followups-daily',
  '0 16 * * *',
  replace(j.command, '/functions/v1/manage-subscriptions', '/functions/v1/store-followups')
)
  from cron.job j
 where j.jobname = 'manage-subscriptions-daily'
   and j.command like '%/functions/v1/manage-subscriptions%';

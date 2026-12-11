-- Install after the cleanup Edge Function and Vault secrets are configured.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('abdel-product-image-cleanup', '* * * * *', $job$
  select net.http_post(
    url := rtrim(project_url.decrypted_secret, '/') || '/functions/v1/product-image-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-product-image-cleanup-secret', cleanup_secret.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets project_url
  cross join vault.decrypted_secrets cleanup_secret
  where project_url.name = 'abdel_product_image_project_url'
    and cleanup_secret.name = 'abdel_product_image_cleanup_secret';
$job$);

# Product image cleanup

The database queues a managed photo when a product is permanently deleted, its photo is replaced, or its registered upload is abandoned. Archived products count as references. Unfinished uploads are eligible for cleanup after one hour. A failed Storage request stays in the queue and retries. The worker uses the Storage API to delete the object and its backing file.

## Deploy

1. Set `PRODUCT_IMAGE_CLEANUP_SECRET` as a Supabase Edge Function secret. Use a new random secret for this job. Store the same value in Supabase Vault as `abdel_product_image_cleanup_secret`. Store the project URL as `abdel_product_image_project_url` in Vault.
2. Deploy `product-image-cleanup` with `supabase functions deploy product-image-cleanup --no-verify-jwt`. The function validates the dedicated secret on every request.
3. Apply the product-image cleanup migration and deploy the updated admin files together. Photo uploads use the new registration RPC before writing to Storage.
4. Run [the cleanup job SQL](../../jobs/product-image-cleanup.sql) once. It schedules the worker every minute.

The private `abdel_private.product_image_cleanup` table records attempts and the last error. Completed entries prevent reuse of a retired Storage key. The job processes paths queued by the new workflow. Existing untracked files require a separate inventory before removing them.

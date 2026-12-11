import { createCleanupHandler } from "./worker.mjs";

Deno.serve(createCleanupHandler({
    url: Deno.env.get("SUPABASE_URL"),
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    secret: Deno.env.get("PRODUCT_IMAGE_CLEANUP_SECRET")
}));

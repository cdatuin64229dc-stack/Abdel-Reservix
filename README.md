# Abdel Dry Goods Online Reservation

Abdel Dry Goods Online Reservation is a static storefront and administrator dashboard backed by Supabase Auth and PostgreSQL.

## Project structure

```text
Abdel.html                     Customer storefront
admin.html                     Administrator dashboard
assets/
  css/
    customer/                  Storefront and account styles
    admin/                     Dashboard and SKU styles
    shared/                    Shared UI, calendar and inquiry styles
  js/
    customer/                  Storefront, catalog, navigation and tutorial
    admin/                     Dashboard and owner controls
    auth/                      Account, password and recovery flows
    inventory/                 SKU management and reservation usage
    reservations/              Reservation and pickup features
    inquiries/                 Conversations and attachments
    notifications/             Customer notifications
    supabase/                  Public settings, client and RPC adapter
    shared/                    Shared browser utilities, where used
    data/                      Catalog and image mappings, where used
    vendor/                    Supabase browser SDK and license
  images/                      Product art and storefront images
  video/                       Walkthrough and captions
supabase/
  migrations/                  Database functions, access rules and schema history
  seeds/                       Optional sample products
  templates/                   Auth email templates
tools/                         Local static server
tests/                         Browser, client and isolated database tests
```

The two historical project copies have different admin screens and supporting files. The Documents copy contains the current inventory editing interface and an archived PHP implementation under `legacy/php/`. The OneDrive copy also includes older storefront entry points used by existing tests. The primary storefront and dashboard keep their existing URLs.

## Run locally

Install Node.js 22 or later and run:

```sh
node tools/serve.mjs
```

Open [the storefront](http://127.0.0.1:5500/Abdel.html) or [the administrator dashboard](http://127.0.0.1:5500/admin.html). Use the repository copy containing the dashboard you want to run. Administrator permissions are enforced by Supabase. Use a store owner account for admin features.

## Deploy

1. Publish `Abdel.html`, `admin.html`, and the browser assets under `assets/css/`, `assets/js/`, `assets/images/`, and `assets/video/` to a static HTTPS host. Keep those relative paths. Set the host's home page to `Abdel.html` if the site should open at the root.
2. Keep `supabase/`, any database backups, `legacy/`, `tests/`, and `tools/` outside the public site. Put only the project URL and publishable or legacy anon key in `assets/js/supabase/supabase-config.js`. Store database passwords, SMTP passwords, and service credentials outside the frontend.
3. Configure the storefront URL in Supabase Auth's Site URL and redirect settings. Keep existing authentication callback paths working. Route /inventory.html to /Abdel.html with its query string and URL fragment, and include inventory-original.html when deploying the OneDrive compatibility pages. For an existing database, keep its applied migrations. For a new database, review and apply the SQL migrations in order and install the Auth templates used by the project.

## Verify

On a checkout with the package manifest, run `npm ci` and `npm test`. Browser tests can be run individually with Node.js 22 and Chrome or Edge. Set `CHROME_PATH` to the browser executable if needed. Browser tests use mock accounts and RPCs. The database tests use isolated PostgreSQL via PGlite. A test with a real account and real email delivery requires the configured Supabase project.

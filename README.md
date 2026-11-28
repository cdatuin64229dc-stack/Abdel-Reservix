# Abdel Dry Goods Trading — Supabase

A static HTML/CSS/JavaScript storefront using Supabase PostgreSQL and Supabase Auth.
Start with SETUP.md. The supplied project URL and public key are already configured;
run the database migration and configure Auth email/redirect settings before use.

## Files

- inventory.html — page markup and ordered scripts.
- admin.html — dedicated dashboard, restricted to verified store owners.
- assets/js/admin.js, assets/css/admin.css — admin overview, reservations, stock editing, and replies.
- assets/css/ — store/account styles.
- assets/js/data/ — sample catalog and product-image paths.
- assets/js/supabase-config.js — public project configuration.
- assets/js/supabase-client.js — client creation, Auth events, and error handling.
- assets/js/api.js — Supabase Auth and transactional RPC adapter.
- assets/js/accounts.js — sign-in, signup, email-code verification/resend, and sign-out.
- assets/js/password-reset.js — email reset-code entry, resend, and new-password screens.
- assets/js/password-fields.js — shared show/hide password controls for customer and admin forms.
- assets/js/catalog.js, reservations.js, inquiries.js, owner.js — feature views.
- assets/js/core.js, app.js — shared state, dialogs, and startup.
- assets/js/walkthrough.js — video chapter controls.
- assets/js/vendor/ — pinned Supabase SDK and license.
- assets/images/ — product images and video poster.
- assets/video/ — narrated, looping walkthrough and English captions.
- supabase/migrations/001_abdel.sql — tables, RLS, access grants, and RPC functions.
- supabase/seeds/additional-products.sql — seven extra starter products with zero stock and reservations paused.
- supabase/templates/confirm-signup.html — signup email body containing the verification code.
- supabase/templates/reset-password.html — password-reset email body containing the recovery code.
- tools/serve.mjs — optional dependency-free local static server.
- tests/ — isolated PostgreSQL/client tests and narration utility.
- legacy/php/ — previous PHP/MySQL implementation, not used by this app.

## Local use

Open with VS Code Live Server, or run npm start with Node.js 22+ and open
http://127.0.0.1:5500/inventory.html . There is no PHP/XAMPP requirement.

Admins can open http://127.0.0.1:5500/admin.html or select Owner dashboard after
signing in to the store. Customers cannot access admin records or actions. Owner
roles are assigned in the database, never through a signup form.

After npm install, npm test runs the isolated database and client tests. Production
does not need Node or npm if the frontend is hosted by a static web host.

With Chrome installed, `node tests/admin-browser.mjs` checks the dashboard's access
restrictions and management controls on desktop and mobile using mocked data.

Only public Supabase settings belong in assets/js/supabase-config.js. Keep database
and SMTP credentials out of the repository and browser code. Apply the migration
through Supabase's SQL Editor; owner provisioning is documented in SETUP.md.

# Admin features — 20 November 2026

The existing reservation dashboard is extended in place. Open `admin.html` with
Live Server, or sign in as an owner on `inventory-original.html` and choose
Admin dashboard. Customer page design and the existing reservation and enquiry
sections are retained. A backup made before these changes is in
`.recovery/admin-features/`.

The migration `migrations/20261120150230_admin_features.sql` is installed in
Supabase project `beinssyvnwjwhrmljhyx`. Its version matches the remote migration
history. Apply it once after `001_abdel.sql` when setting up a new database.
All 23 existing product records were preserved.

Features added:

- Product creation, editing, deletion, and JPG/PNG/WebP photos. Photos are resized
  to JPEG, up to 1600 pixels, and stored in the public `abdel-product-images`
  bucket. Only authenticated database owners can upload or delete photos.
- Products with reservation or movement history are archived when removed.
  They disappear from the customer catalog while their historical records remain.
- Stock in/out adjustments require a reason. Reserved units cannot be removed.
  Product editing does not reset stock. Change quantities through Inventory.
- On-hand stock includes units reserved for pickup; available stock excludes
  reservations. Collected orders are logged automatically without subtracting
  those units twice. Opening balances start the ledger; earlier stock movements
  are not reconstructed.
- Registered customer lists, per-product low-stock thresholds, and CSV reports.
  Date filters apply to reservation creation dates in Asia/Manila. Inventory
  values are current snapshots. Collected reservation values are not payment,
  profit, or accounting records. CSV cells are protected against formula input.
- Automatic in-app notifications for reservation creation/status changes and
  enquiry replies. Customers read these from Notifications and can mark their
  own alerts read. Visible customer pages check for updates every 30 seconds.
  These notifications do not send email or SMS.
- Store name, address, contact number, and hours appear on the customer page.
  Owners can grant/revoke admin access for registered accounts. Database checks
  prevent removal of the last admin and reject role changes by customers.

Security and validation:

- New tables use RLS; client writes go through guarded PostgreSQL functions.
- Permissions use `auth.uid()` and the database profile, not user-editable metadata.
- The customer list does not return passwords or private Auth metadata.
- Admin data, cached form content, and notifications clear on sign-out.
- Browser tests mock all Auth calls, uploads, and database writes. They do not
  send emails, create live accounts, or change real reservations.
- Database tests use isolated PostgreSQL via PGlite.

Validation commands use the portable Node toolchain already installed in the
temporary `abdel-supabase-tools` directory:

```text
tests/admin-features-database.mjs           38 checks (PGLITE_MODULE required)
tests/admin-features-browser.mjs            22 checks
tests/store-enhancements-browser.mjs         9 checks
tests/reservation-dashboard-browser.mjs     29 checks
tests/original-accounts-browser.mjs         14 checks
```

Supabase advisors were reviewed after installation. Public bootstrap/catalog
functions intentionally serve the public store. Authenticated SECURITY DEFINER
functions use fixed search paths, explicit grants, and ownership checks. The
existing private rate-limit table has RLS with no client policies by design.
Auth leaked-password protection is an existing project setting and was not
changed. SMTP and email-confirmation settings are also unchanged.

Dashboard refresh uses a separate loading screen while the saved session and
owner permissions are checked. Read requests time out after 15 seconds and offer
a retry without clearing the stored session. Tests cover the loading state,
timeout, and recovery without another login.

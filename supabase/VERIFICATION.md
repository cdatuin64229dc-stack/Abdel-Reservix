# Supabase verification — 17 November 2026

Project: Abdel Dry Goods (`beinssyvnwjwhrmljhyx`).

Completed:

- Project is healthy and the database migration is installed.
- All eight products are returned by the live catalog/bootstrap function.
- Row-level security is enabled on the four public store tables.
- Anonymous users have no direct read access to profiles, reservations, or inquiries.
- Customers have no direct table INSERT/UPDATE/DELETE privileges.
- Reservation/owner-action functions are not executable by anonymous users.
- Function search paths are fixed; privileged actions check the database profile.
- The browser successfully loaded the live catalog using the configured public key.
- 41 isolated PostgreSQL, 51 client-adapter, 27 storefront browser, and 28 admin
  browser checks passed on 18 November 2026.
- Browser write/auth/email actions were mocked. No live accounts or emails were created.
- Local app started at http://127.0.0.1:5500/inventory.html .
- Dedicated admin dashboard at http://127.0.0.1:5500/admin.html with verified-owner
  access checks, reservation management, inventory editing, and inquiry replies.
- The selected owner account is registered and verified. Its database profile was
  assigned the owner role on 18 November 2026 and the result was queried again.
- Admin browser tests blocked Supabase network requests and used mock records.
  No live customer reservations, stock, or inquiries were changed by these tests.
- Supabase security advisors were checked again; the intentional findings below remain.

Remaining:

- Set or confirm Minimum password length is 8 in Auth's Email provider settings.
  Signup and password-reset validation were updated to eight on 18 November 2026.
  Auth configuration is not exposed by the connected database tools.

- The user confirmed the Dashboard says SMTP setup is required before editing
  email templates. Configure custom SMTP first; no SMTP credentials have been
  installed by the connected tools.
- After SMTP setup, save `templates/confirm-signup.html` as Supabase's Confirm signup email template,
  then register an actual customer/owner account and enter the emailed code.
- Save `templates/reset-password.html` as the separate Reset password template.
  The app now verifies recovery codes before showing the new-password form.
  Live recovery delivery, expiry, wrong token type, and one-time use require
  real-provider checks; automated client/browser tests use mocked Auth responses.

- Confirm Auth Site URL/redirect settings for the actual local or hosted URL.
- Verify real email delivery and configure custom SMTP in the Supabase Dashboard
  when needed. The connected database tools do not expose Auth/SMTP configuration.

Advisor findings reviewed:

- The catalog/bootstrap and authenticated store RPCs are intentionally callable
  SECURITY DEFINER endpoints with explicit role grants and actor checks. Supabase
  still flags those privileged API endpoints for review; the warnings have not
  been suppressed. References:
  [anonymous definer functions](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable),
  [authenticated definer functions](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- The private rate-limit table intentionally has no client RLS policies: browser
  access is denied and guarded backend functions manage it.
  [RLS without policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- Unused-index notices are expected before customers create reservations and
  inquiries. Indexes were retained for those queries.
  [Unused index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

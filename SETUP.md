# Connect the project to Supabase

The frontend now uses Supabase PostgreSQL and Supabase Auth. PHP, Apache, MySQL,
and XAMPP are not required. The old implementation is preserved in legacy/php/.

## 1. Install the database

The migration for the configured project was installed and verified on 17 November
2026. See supabase/VERIFICATION.md for completed checks and remaining setup. The
following installation instructions are retained for new projects or reinstalling.

Open your project in the Supabase Dashboard, select SQL Editor, and run the complete
contents of supabase/migrations/001_abdel.sql.

Optionally review the SQL files under supabase/seeds/ for extra starter
products (15 total). Their prices are placeholders for review, with zero stock
and reservations paused. Set actual prices, quantities, and availability in the
admin Inventory tab before accepting requests. Existing product rows are preserved.

The script installs the abdel_* tables, eight sample products, access policies, and
transactional database functions. It preserves existing rows when rerun. Do not
import the archived MySQL schema into Supabase.

The public browser key cannot install tables or policies. This step must be done
in the project's SQL Editor by someone who manages the project.

## 2. Public connection settings

assets/js/supabase/supabase-config.js already contains the supplied project URL and
publishable key. These are safe browser settings, not database administrator
credentials. Never put a secret key, service_role key, database password, or SMTP
password in that file or anywhere under assets/.

The Supabase browser SDK is pinned to 2.119.0 and included locally under
assets/js/vendor/, with its MIT license.

## 3. Run the page

Option A: open Abdel.html using VS Code Live Server.

Option B: if Node.js 22 or newer is installed, run:

    npm start

Then open http://127.0.0.1:5500/Abdel.html .
No npm install is needed to run the app; the server uses Node built-ins.

Do not double-click the HTML file. A local HTTP server is needed for authentication
redirects and external media. Use HTTPS for your public website.

## 4. Configure Supabase Auth

In the project's Authentication settings:

- Enable email/password sign-up and keep Confirm email enabled.
- Set the minimum password length to 8 characters to match signup and password reset.
- Set Site URL to your website's address.
- Add the exact confirmation and recovery redirect URLs for the address you use.

Password policy is managed under Authentication -> Sign In / Providers -> Email.
Set Minimum password length to 8 and save. The connected database tools and the
public browser key cannot read or change this Auth configuration. If an older
setting requires more characters, Supabase will still reject shorter passwords
even though the app accepts eight. Existing passwords remain usable.

Project settings: https://supabase.com/dashboard/project/beinssyvnwjwhrmljhyx/auth/providers?provider=Email
Reference: https://supabase.com/docs/guides/auth/password-security

For the included local server, add:

    http://127.0.0.1:5500/Abdel.html
    http://127.0.0.1:5500/Abdel.html?mode=recovery

If Live Server uses localhost instead, add the equivalent localhost URLs. Add your
actual HTTPS website URLs when publishing. Password reset continues to use an
recovery-link fallback; signup and password reset both have code-entry screens.

Customers cannot sign in with a password until they verify their email. After
registration, the app opens a verification screen. The customer checks Gmail or
their email provider and enters the 6-digit code. Supabase validates it and signs
the customer in. Incorrect, expired, and previously used codes are rejected.
Code entry and resend are also available on the sign-in screen. Forgot password
requests a recovery code. The customer must verify it before choosing a new
password. Recovery tokens use Supabase's recovery flow, not signup confirmation.
Existing recovery links continue to work.

### Set the signup email template to send a code

Configure custom SMTP in step 5 first if the Dashboard says "Set up custom SMTP
to edit templates." The project currently shows this restriction. New Free plan
projects using Supabase's default sender cannot customize these templates until
an external sender is configured:
https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier

In Supabase Dashboard, open Authentication -> Emails -> Templates -> Confirm signup.
Set the subject to `Your Abdel Dry Goods Online Reservation verification code`, then replace the email
body with the contents of `supabase/templates/confirm-signup.html` and save it.
The essential template variable is `{{ .Token }}`: Supabase replaces it with the
actual one-time code. Do not replace it with a fixed number or `{{ .TokenHash }}`.

Also open Templates -> Reset password and replace its body with the contents of
`supabase/templates/reset-password.html`, then save. This separate template must
contain `{{ .Token }}` as well. Changing Confirm sign up does not change password
reset emails. The connected tools cannot install either Auth email template.

Keep Confirm email enabled. Configure the email OTP expiry in Supabase if you want
a particular lifetime. The app does not generate codes, store them, compare them
locally, or promise a lifetime different from the project settings.

This Dashboard change is required: without it, Supabase's default signup template
may send only a confirmation link. Database SQL and the public project key cannot
change Auth email templates. The connected database tools do not expose this Auth
configuration setting. Real delivery also requires the SMTP setup in step 5.

Supabase documentation:
https://supabase.com/docs/guides/auth/auth-email-templates
https://supabase.com/docs/reference/javascript/auth-verifyotp

Supabase manages tokens, refresh, confirmation expiry, password hashing, and Auth
rate limits. Do not turn off email confirmation just to bypass an email-delivery
problem: Supabase would then mark addresses confirmed without proving inbox access.
If it was disabled previously, review those accounts before allowing reservations.

## 5. Configure verification email delivery

For normal customer email delivery, configure custom SMTP in Supabase Auth.
The default Supabase email service restricts delivery to project team addresses and
is intended for limited testing, not general customer signup:

https://supabase.com/docs/guides/auth/auth-smtp

You may use a supported email provider, or Gmail SMTP with an App Password if your
Google account supports it. Configure credentials only in the Supabase Dashboard:

- Host: smtp.gmail.com
- Port: 587
- Username/sender: the store's Gmail address
- Password: its Google App Password, not its regular password

For a Gmail sender, enable Google 2-Step Verification, then create an App Password
named Abdel Dry Goods Trading at https://myaccount.google.com/apppasswords . In Supabase,
open Authentication -> Emails -> SMTP Settings and enable Custom SMTP. Enter the
Gmail address as both Sender email and Username, use Abdel Dry Goods Online Reservation as Sender
name, and enter the host, port, and App Password above. Save before returning to
Templates -> Confirm sign up to install the code template.

Google App Passwords may be unavailable for a school/work-managed account. A
store or personal Gmail account that supports App Passwords can be the sender;
it does not need to match the app administrator's email address. Otherwise use
the SMTP credentials from another supported email provider.

After saving the template, request a fresh code in the app and open the newest
email. Previously delivered confirmation-link emails do not change. If the
account was already verified using its link, sign in with its existing password.

Google App Password setup:
https://support.google.com/accounts/answer/185833

No SMTP secrets belong in the frontend. Custom SMTP and redirect URLs still need
to be configured in the Dashboard; a public project key cannot configure them.

## 6. Grant the store owner access

After installing the migration, register the owner's account through this app and
verify its email. Then run this in the Supabase SQL Editor, replacing the address:

    update public.abdel_profiles p
    set role = 'owner'
    from auth.users u
    where u.id = p.id
      and lower(u.email) = lower('YOUR_OWNER_EMAIL')
      and u.email_confirmed_at is not null
    returning p.id, p.role;

Refresh the page or sign in again. The Owner dashboard button will appear.
Open http://127.0.0.1:5500/admin.html directly or select Owner dashboard in the store.
The dedicated dashboard provides an overview, searchable reservation approvals,
collection/cancellation controls, inventory editing, and inquiry replies. A customer
account or an unverified owner account cannot open these views. Database functions
check admin access for every private read and management action.

The owner account selected for this project was verified and assigned the owner
role on 18 November 2026. The SQL above is retained for adding future owners.
Signup metadata cannot grant owner access, and clients have no direct write access
to roles, products, reservations, or replies. Owner actions are guarded in database
functions; customer reads are restricted by Row Level Security.

Use accounts created through this app after the migration. Pre-existing Supabase
users from other applications do not automatically have a store profile.

## 7. Check the complete flow

1. Register a customer, receive the email, and enter its 6-digit code in the app.
2. Reserve an item and check My reservations.
3. Sign in as the owner in another browser and approve it.
4. Refresh the customer's records to see Approved.
5. After in-store pickup, the owner marks it Collected.
6. Try a second customer; they must not see the first customer's records.
7. Test Forgot password: receive a reset code, reject an invalid code, verify the
   latest correct code, and set a new password. Confirm signup codes cannot be
   used as recovery codes and used recovery codes cannot be reused.

Stock/prices, ownership, owner permissions, quantity/date limits, five active
reservations, and request rate limits are enforced in PostgreSQL functions. RLS also
restricts direct table reads. Email verification confirms inbox access, not legal
identity. Supabase sessions use browser storage; keep the frontend free of injected
scripts and follow the project's Auth security settings.

A global password-reset sign-out revokes refresh sessions. Already-issued access
JWTs may remain valid until expiry; this is standard Supabase session behavior.

## Tests and deployment

For local, isolated tests, install Node.js 22+, run npm install, then npm test.
Database tests use PGlite's actual PostgreSQL engine and mock the auth schema; no
live project data is changed and no real email is sent. Client tests mock the SDK
to verify the frontend adapter and recovery/resend handling. Live Supabase Auth,
SMTP delivery, deployed RLS, and redirect URLs must also be tested after setup.

Publish Abdel.html, admin.html, and assets/ together on a static host. Do not publish legacy/,
tests/, supabase/, or server credentials. The included Node server serves only the
frontend and its public assets.

References:
https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/database/functions
https://supabase.com/docs/reference/javascript/auth-signup
https://supabase.com/docs/guides/auth/redirect-urls

# Accounts and email verification with XAMPP

The page markup is in `inventory.html`. Styles, JavaScript, images, and the narrated
video are organized under `assets/`. See `README.md` for the folder map. Copy the
whole project, including `assets/` and `backend/`, when setting up XAMPP.
Real accounts require the included PHP API and database. Verification is enforced on
the server. The old browser-local records are left untouched and are not assigned to
new accounts, because their ownership cannot be verified.

## 1. Run the project through XAMPP

Use PHP 8.1 or newer with PDO MySQL and OpenSSL enabled. Copy the **entire project**
to `C:\xampp\htdocs\abdel`, then start Apache and MySQL in the XAMPP Control Panel.
Open `http://localhost/abdel/inventory.html`; do not double-click the HTML file.

## 2. Create the database

Open `http://localhost/phpmyadmin`, choose SQL, and run the following after replacing
the example database password with your own:

```sql
CREATE DATABASE abdel_inventory CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'abdel_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_YOUR_DATABASE_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES ON abdel_inventory.* TO 'abdel_app'@'127.0.0.1';
```

Copy `backend/config.example.php` to `backend/config.php`, then set the database
password and confirm the host, port, and database name. Run this from the project
folder in PowerShell:

```powershell
& C:\xampp\php\php.exe backend/setup.php
```

This creates the tables and eight sample products. Rerunning it preserves existing
accounts, reservations, prices, and stock. After setup, remove the database user's
CREATE and REFERENCES privileges if they are no longer needed:

```sql
REVOKE CREATE, REFERENCES ON abdel_inventory.* FROM 'abdel_app'@'127.0.0.1';
```

## 3. Configure verification emails sent through Gmail

In the **store's sending Gmail account**, enable Google 2-Step Verification and
create an App Password. Google documents this at
https://support.google.com/accounts/answer/185833 . App Password availability can
depend on the account's security settings or organization policy.

Set these values in the server-only `backend/config.php`:

```php
'smtp' => [
    'host' => 'smtp.gmail.com',
    'port' => 587,
    'encryption' => 'tls',
    'auth' => true,
    'username' => 'YOUR_STORE_ACCOUNT@gmail.com',
    'password' => 'YOUR_GOOGLE_APP_PASSWORD',
    'from_email' => 'YOUR_STORE_ACCOUNT@gmail.com',
    'from_name' => 'Abdel Dry Goods',
],
```

Use the App Password without spaces. Do not use the normal Gmail password, put
credentials in the HTML, or commit `backend/config.php`. Environment variables are
also supported by the example configuration. No Composer install is required:
PHPMailer 7.2.0 and its license are included under `backend/lib/PHPMailer`.

Customers can register with Gmail or another email provider. They receive a link,
open it to verify their inbox, and sign in. Links expire in 30 minutes and work once.
Unverified accounts can sign in to resend a link, but cannot reserve or send inquiries.
Password reset also uses a single-use emailed link and signs out previous sessions.

If SMTP is missing or delivery fails, the app reports the error and does **not** mark
the account verified. No test verification link or bypass is shown to customers.

## 4. Set up the owner account

Register normally and verify the owner's email. Then run this command **on the
server**, replacing the address:

```powershell
& C:\xampp\php\php.exe backend/setup.php owner YOUR_STORE_ACCOUNT@gmail.com
```

Sign in again. The Owner dashboard button now appears. Public registration always
creates a customer; there is no public owner-registration form or default owner
password. Customers cannot read other customers' reservations or inquiries, approve
requests, change stock, or reply as the store owner.

## 5. Try the complete flow

1. Create an account, open the email link, and sign in.
2. Reserve an item and check My reservations. Its initial status is Pending.
3. In a different browser, sign in as the owner and approve the request.
4. Refresh the customer's reservations to see Approved.
5. After in-store payment and pickup, the owner marks the reservation Collected.

Stock is checked in a database transaction. Customers may have five active
reservations, reserve 1–10 units per request, and choose pickup within 90 days.
Login, email, inquiry, and reservation attempts are rate-limited. Passwords are
hashed, links are stored as hashes, and sessions use HttpOnly/SameSite cookies with
CSRF protection. Email verification proves inbox access; it does not establish
legal identity or eliminate scams. Confirm the reservation reference at pickup.

## Before letting customers use it remotely

Set `app_url` to the actual **HTTPS** address. A localhost verification link only
opens correctly on the computer running XAMPP, not on a customer's phone. Keep the
backend folder inaccessible over HTTP (the included Apache `.htaccess` does this),
keep secrets and backups out of public paths, and serve the account pages over HTTPS.
The included root `.htaccess` also disables directory listings and blocks SQL/config
documentation downloads. Use a maintained server for public use.

## Tests

`tests/run.ps1 -Php C:\xampp\php\php.exe` runs isolated account/API tests using a
temporary SQLite database and a loopback-only SMTP catcher. No messages are sent to
Gmail or any external recipient. The test runtime needs PDO SQLite and OpenSSL.
Tests cover verification, expiry/reuse, account isolation, owner permissions,
password reset/session revocation, stock limits, and CSRF/rate limits. MySQL and real
Gmail delivery must also be checked on your configured XAMPP installation.

If Windows blocks scripts, run this process-only command; it does not change the
machine's execution policy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/run.ps1 -Php C:\xampp\php\php.exe
```

References: PHP password hashing: https://www.php.net/passwords ; sessions:
https://www.php.net/session.security.management ; PHPMailer:
https://github.com/PHPMailer/PHPMailer/tree/v7.2.0

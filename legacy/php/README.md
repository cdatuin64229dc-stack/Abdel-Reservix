# Abdel Dry Goods

Open `inventory.html` through XAMPP. Follow [SETUP.md](SETUP.md) for the database,
Gmail verification, and owner-account setup. Copy the entire project to
`C:\xampp\htdocs\abdel`; the HTML file now depends on the accompanying assets.

## Project structure

```text
inventory.html                  Page markup
assets/
  css/
    style.css                   Store layout, components, and responsive styles
    account.css                 Verification and password-reset page styles
  js/
    data/products.js            Sample catalog and product image paths
    core.js                     Shared state, dialogs, and form helpers
    api.js                      PHP API requests and response handling
    accounts.js                 Registration, login, verification, and sign-out
    catalog.js                  Product cards, search, filters, and detail views
    reservations.js             Reservation forms and customer records
    owner.js                    Owner dashboard, stock, and approval controls
    inquiries.js                Customer questions and owner replies
    walkthrough.js              Video controls and chapter synchronization
    app.js                      Page startup and static button bindings
  images/
    products/                   Eight product JPEGs and generation prompts
    walkthrough-poster.jpg      Video thumbnail
  video/
    reservation-walkthrough.webm Narrated video, including audio
    reservation-walkthrough.en.vtt English captions
api.php                         API routing and JSON responses
verify.php                      Email verification endpoint
reset.php                       Password reset endpoint
backend/
  app.php                       Loads the backend components
  configuration.php             Reads server configuration
  database.php                  Database connection and transaction helpers
  helpers.php                   Errors, validation, and text formatting
  security.php                  Sessions, CSRF, and rate limits
  auth.php                      Account/session checks and email tokens
  mail.php                      Verification and reset email delivery
  catalog.php                   Products and stock management
  reservations.php              Reservation ownership and status changes
  account-page.php              Shared account-page response handling
  views/account.php             Verification/reset HTML template
  config.example.php            Configuration template; copy to config.php
  schema.sql                    Database tables
  setup.php                     Database initialization and owner provisioning
  lib/PHPMailer/                Included email library and license
tests/                          API tests and media-generation utilities
```

JavaScript files use ordered, deferred scripts and shared functions so existing
buttons and generated forms keep working. Startup happens in `assets/js/app.js`.
Image paths are relative to `inventory.html`. Captions load from the `.vtt` file.

The backend folder remains inaccessible over HTTP through its `.htaccess` file.
Only the public API, verification, and password-reset endpoints should be used.
Keep real credentials in `backend/config.php`; that file is ignored by Git.

For changes: edit styles in CSS, account behavior in `accounts.js`, product display
in `catalog.js`, and stock/approval controls in `owner.js`. To rebuild narration,
`tests/add-video-audio.ps1` writes the video and captions to `assets/video/`.

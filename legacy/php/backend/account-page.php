<?php
declare(strict_types=1);
require_once __DIR__ . '/app.php';
ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
start_session();
function account_page(string $title, string $message, string $form = ''): never {
    require __DIR__ . '/views/account.php';
    exit;
}

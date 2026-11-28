<?php
declare(strict_types=1);
require __DIR__ . '/backend/account-page.php';
try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') throw new AppError('METHOD', 'Open the verification link from your email.', 405);
    rate_limit('verify-link', 30, 900);
    use_account_token((string)($_GET['token'] ?? ''), 'verify');
    account_page('Email verified', 'Your email is verified. Sign in to reserve items and send inquiries. Your email confirms access to your inbox; it does not verify your legal identity.');
} catch (Throwable $e) {
    http_response_code($e instanceof AppError ? $e->status : 503);
    account_page('Verification unavailable', $e instanceof AppError ? $e->getMessage() : 'The account server is unavailable. Contact the store or try again later.');
}


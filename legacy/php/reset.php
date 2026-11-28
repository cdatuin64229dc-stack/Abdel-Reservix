<?php
declare(strict_types=1);
require __DIR__ . '/backend/account-page.php';
try {
    rate_limit('reset-link', 30, 900);
    $token = (string)($_POST['token'] ?? $_GET['token'] ?? '');
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        check_csrf($_POST['csrf'] ?? null);
        $password = valid_password($_POST['password'] ?? null);
        if (!hash_equals($password, (string)($_POST['confirm'] ?? ''))) throw new AppError('VALIDATION', 'The passwords do not match. Open your reset link and try again.');
        use_account_token($token, 'reset', $password);
        account_page('Password updated', 'Your previous sessions have been signed out. Sign in with your new password.');
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') throw new AppError('METHOD', 'Open the reset link from your email.', 405);
    token_record($token, 'reset');
    $form = '<form method="post" action="reset.php"><input type="hidden" name="token" value="' . h($token) . '"><input type="hidden" name="csrf" value="' . h(csrf_token()) . '"><label for="password">New password</label><input id="password" name="password" type="password" minlength="12" maxlength="72" autocomplete="new-password" required><label for="confirm">Confirm password</label><input id="confirm" name="confirm" type="password" minlength="12" maxlength="72" autocomplete="new-password" required><button>Update password</button></form>';
    account_page('Choose a new password', 'Use a unique password of at least 12 characters. This link can be used once and expires after 30 minutes.', $form);
} catch (Throwable $e) {
    http_response_code($e instanceof AppError ? $e->status : 503);
    account_page('Password reset unavailable', $e instanceof AppError ? $e->getMessage() : 'The account server is unavailable. Contact the store or try again later.');
}


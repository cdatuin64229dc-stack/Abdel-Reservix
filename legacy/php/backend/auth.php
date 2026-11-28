<?php
declare(strict_types=1);

function current_user(): ?array {
    if (!isset($_SESSION['uid'])) return null;
    $user = query('SELECT id,name,email,phone,role,verified_at,session_version FROM users WHERE id=?', [$_SESSION['uid']])->fetch();
    if (!$user || $user['session_version'] != ($_SESSION['version'] ?? -1) || time() - ($_SESSION['last_activity'] ?? 0) > 1800) {
        unset($_SESSION['uid'], $_SESSION['version']);
        session_regenerate_id(true);
        return null;
    }
    $_SESSION['last_activity'] = time();
    $user['id'] = (int)$user['id'];
    $user['verified'] = $user['verified_at'] !== null;
    unset($user['session_version'], $user['verified_at']);
    return $user;
}

function require_user(bool $verified = true, bool $owner = false): array {
    $user = current_user();
    if (!$user) throw new AppError('AUTH_REQUIRED', 'Sign in to your account to continue.', 401);
    if ($verified && !$user['verified']) throw new AppError('EMAIL_UNVERIFIED', 'Verify your email before making reservations or sending inquiries.', 403);
    if ($owner && $user['role'] !== 'owner') throw new AppError('FORBIDDEN', 'Only the store owner can access this feature.', 403);
    return $user;
}

function sign_in(array $user): void {
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$user['id'];
    $_SESSION['version'] = (int)$user['session_version'];
    $_SESSION['last_activity'] = time();
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function token_record(string $token, string $purpose, bool $lock = false): array {
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) throw new AppError('INVALID_LINK', 'This link is invalid or has expired. Request a new link.');
    $row = query('SELECT * FROM email_tokens WHERE token_hash=? AND purpose=?' . ($lock ? lock_sql() : ''), [hash('sha256', $token), $purpose])->fetch();
    if (!$row || (int)$row['expires_at'] <= time()) throw new AppError('INVALID_LINK', 'This link is invalid or has expired. Request a new link.');
    return $row;
}

function use_account_token(string $token, string $purpose, ?string $password = null): void {
    transact(function () use ($token, $purpose, $password) {
        $row = token_record($token, $purpose, true);
        if ($purpose === 'verify') query('UPDATE users SET verified_at=? WHERE id=?', [now_utc(), $row['user_id']]);
        else query('UPDATE users SET password_hash=?,session_version=session_version+1 WHERE id=?', [password_hash(valid_password($password), PASSWORD_DEFAULT), $row['user_id']]);
        query('DELETE FROM email_tokens WHERE user_id=? AND purpose=?', [$row['user_id'], $purpose]);
    });
}

function bootstrap(): array {
    $user = current_user();
    return ['user' => $user, 'products' => products(), 'bookingCount' => $user ? (int)query('SELECT COUNT(*) FROM reservations WHERE user_id=?', [$user['id']])->fetchColumn() : 0];
}

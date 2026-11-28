<?php
declare(strict_types=1);

function start_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('abdel_session');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off', 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
}

function csrf_token(): string {
    return $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function check_csrf(?string $token): void {
    if (!$token || !hash_equals(csrf_token(), $token)) throw new AppError('CSRF', 'Your session changed. Refresh this page and try again.', 403);
}

function rate_limit(string $action, int $limit, int $seconds, ?string $identity = null): void {
    $bucket = hash('sha256', $action . '|' . ($identity ?? ($_SERVER['REMOTE_ADDR'] ?? 'cli')) . '|' . intdiv(time(), $seconds));
    $suffix = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql'
        ? ' ON DUPLICATE KEY UPDATE hits=hits+1'
        : ' ON CONFLICT(bucket) DO UPDATE SET hits=hits+1';
    query('INSERT INTO rate_limits(bucket,hits,expires_at) VALUES(?,1,?)' . $suffix, [$bucket, time() + $seconds]);
    if ((int)query('SELECT hits FROM rate_limits WHERE bucket=?', [$bucket])->fetchColumn() > $limit) {
        throw new AppError('RATE_LIMIT', 'Too many attempts. Please wait before trying again.', 429);
    }
    if (random_int(1, 100) === 1) query('DELETE FROM rate_limits WHERE expires_at<?', [time()]);
}

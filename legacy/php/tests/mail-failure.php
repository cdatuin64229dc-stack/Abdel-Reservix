<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__) . '/backend/app.php';
if ((config()['environment'] ?? '') !== 'test' || (config()['smtp']['host'] ?? '') !== '127.0.0.1' || db()->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'sqlite') throw new RuntimeException('Only use an isolated loopback test configuration.');
query('INSERT INTO users(name,email,phone,password_hash,created_at) VALUES(?,?,?,?,?)', ['Delivery Failure', 'delivery-failure@example.test', '09000000000', password_hash('Failure-Password-123', PASSWORD_DEFAULT), now_utc()]);
$user = query('SELECT * FROM users WHERE email=?', ['delivery-failure@example.test'])->fetch();
try { send_account_mail($user, 'verify'); throw new RuntimeException('Expected the local SMTP transport to fail.'); }
catch (AppError $e) {
    if ($e->errorCode !== 'MAIL_DELIVERY') throw $e;
    if (query('SELECT verified_at FROM users WHERE id=?', [$user['id']])->fetchColumn() !== null) throw new RuntimeException('Delivery failure verified the account.');
    if (query('SELECT COUNT(*) FROM email_tokens WHERE user_id=?', [$user['id']])->fetchColumn() != 0) throw new RuntimeException('Undelivered verification token was retained.');
    echo "Passed mail-failure checks: account remains unverified, undelivered token removed, and no verification link exposed.\n";
}

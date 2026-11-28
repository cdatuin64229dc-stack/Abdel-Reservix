<?php
declare(strict_types=1);

function mail_ready(): void {
    $mail = config()['smtp'] ?? [];
    $testing = (config()['environment'] ?? '') === 'test' && in_array($mail['host'] ?? '', ['127.0.0.1', 'localhost'], true);
    if (empty($mail['host']) || !filter_var($mail['from_email'] ?? '', FILTER_VALIDATE_EMAIL) ||
        (!$testing && (empty($mail['username']) || empty($mail['password']) || !in_array($mail['encryption'] ?? '', ['tls', 'ssl'], true) || empty($mail['auth'])))) {
        throw new AppError('MAIL_SETUP', 'Email verification is not configured yet. The store owner must finish the Gmail settings in backend/config.php.', 503);
    }
}

function send_account_mail(array $user, string $purpose): void {
    mail_ready();
    rate_limit('email-user', 1, 60, (string)$user['id']);
    rate_limit('email-hour', 5, 3600, (string)$user['id']);
    $token = bin2hex(random_bytes(32));
    transact(function () use ($user, $purpose, $token) {
        query('SELECT id FROM users WHERE id=?' . lock_sql(), [$user['id']]);
        query('DELETE FROM email_tokens WHERE user_id=? AND purpose=?', [$user['id'], $purpose]);
        query('INSERT INTO email_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)', [hash('sha256', $token), $user['id'], $purpose, time() + 1800]);
    });
    require_once __DIR__ . '/lib/PHPMailer/Exception.php';
    require_once __DIR__ . '/lib/PHPMailer/SMTP.php';
    require_once __DIR__ . '/lib/PHPMailer/PHPMailer.php';
    $c = config()['smtp'];
    $mailer = new PHPMailer\PHPMailer\PHPMailer(true);
    $link = rtrim(config()['app_url'], '/') . ($purpose === 'verify' ? '/verify.php?token=' : '/reset.php?token=') . $token;
    try {
        $mailer->isSMTP();
        $mailer->Host = $c['host']; $mailer->Port = (int)$c['port'];
        $mailer->SMTPAuth = (bool)($c['auth'] ?? true);
        $mailer->Username = $c['username'] ?? ''; $mailer->Password = $c['password'] ?? '';
        $mailer->SMTPSecure = $c['encryption'] ?? 'tls';
        $mailer->Timeout = 15; $mailer->CharSet = 'UTF-8';
        $mailer->setFrom($c['from_email'], $c['from_name'] ?? 'Abdel Dry Goods');
        $mailer->addAddress($user['email'], $user['name']);
        $mailer->Subject = $purpose === 'verify' ? 'Verify your Abdel Dry Goods account' : 'Reset your Abdel Dry Goods password';
        $mailer->Body = "Hello " . $user['name'] . ",\n\n" . ($purpose === 'verify' ? 'Verify your email to start reserving items:' : 'Choose a new password using this link:') . "\n\n" . $link . "\n\nThis link expires in 30 minutes and can be used once. If you did not request it, you can ignore this email.\n\nAbdel Dry Goods";
        $mailer->send();
    } catch (Throwable $e) {
        query('DELETE FROM email_tokens WHERE token_hash=?', [hash('sha256', $token)]);
        error_log('Abdel account email delivery failed. Check server SMTP configuration.');
        throw new AppError('MAIL_DELIVERY', 'The email could not be sent. Your account may already exist; sign in to resend verification, or contact the store.', 503);
    }
}

<?php
declare(strict_types=1);
require __DIR__ . '/backend/app.php';
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
start_session();
try {
    $action = $_GET['action'] ?? 'bootstrap';
    $reads = ['bootstrap','reservations','inquiries'];
    $method = $_SERVER['REQUEST_METHOD'];
    if (($method === 'GET' && !in_array($action, $reads, true)) || ($method !== 'GET' && $method !== 'POST')) throw new AppError('METHOD', 'Unsupported request method.', 405);
    $data = [];
    if ($method === 'POST') {
        check_csrf($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null);
        if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) throw new AppError('CONTENT_TYPE', 'Send a JSON request.', 415);
        $body = file_get_contents('php://input', false, null, 0, 16385);
        if (strlen($body) > 16384) throw new AppError('SIZE', 'Request is too large.', 413);
        try { $data = json_decode($body, true, 32, JSON_THROW_ON_ERROR); }
        catch (JsonException $e) { throw new AppError('JSON', 'Invalid request data.'); }
        if (!is_array($data)) throw new AppError('JSON', 'Invalid request data.');
    }
    $result = [];
    switch ($action) {
        case 'bootstrap': break;
        case 'register':
            rate_limit('register', 10, 3600);
            mail_ready();
            $email = email_field($data); $name = text_field($data, 'name', 80, 2);
            $phone = text_field($data, 'phone', 20, 7);
            if (!preg_match('/^\+?[0-9() -]{7,20}$/', $phone) || strlen(preg_replace('/\D/', '', $phone)) < 7) throw new AppError('VALIDATION', 'Enter a valid mobile number.');
            $hash = password_hash(valid_password($data['password'] ?? null), PASSWORD_DEFAULT);
            $existing = query('SELECT id FROM users WHERE email=?', [$email])->fetch();
            if (!$existing) {
                try { query('INSERT INTO users(name,email,phone,password_hash,created_at) VALUES(?,?,?,?,?)', [$name, $email, $phone, $hash, now_utc()]); }
                catch (PDOException $e) { if (!query('SELECT id FROM users WHERE email=?', [$email])->fetch()) throw $e; }
                $user = query('SELECT id,name,email FROM users WHERE email=?', [$email])->fetch();
                if (isset($user) && password_verify($data['password'], query('SELECT password_hash FROM users WHERE id=?', [$user['id']])->fetchColumn())) send_account_mail($user, 'verify');
            }
            $result['message'] = 'If this address can be registered, a verification link will arrive shortly. Check Gmail and Spam. Existing customers can sign in.';
            break;
        case 'login':
            $email = email_field($data); $password = $data['password'] ?? '';
            rate_limit('login-ip', 100, 900);
            rate_limit('login-account', 10, 900, hash('sha256', $email));
            $user = query('SELECT * FROM users WHERE email=?', [$email])->fetch();
            $valid = is_string($password) && strlen($password) <= 72 && !str_contains($password, "\0") && password_verify($password, $user['password_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi');
            if (!$user || !$valid) throw new AppError('CREDENTIALS', 'Email or password is incorrect.', 401);
            if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) query('UPDATE users SET password_hash=? WHERE id=?', [password_hash($password, PASSWORD_DEFAULT), $user['id']]);
            sign_in($user);
            break;
        case 'logout':
            $_SESSION = []; session_regenerate_id(true);
            break;
        case 'resend':
            $user = require_user(false);
            if (!$user['verified']) send_account_mail($user, 'verify');
            $result['message'] = $user['verified'] ? 'Your email is already verified.' : 'A fresh verification link has been sent. It expires in 30 minutes.';
            break;
        case 'forgot':
            rate_limit('password-reset', 5, 3600);
            mail_ready(); $email = email_field($data);
            $user = query('SELECT id,name,email FROM users WHERE email=?', [$email])->fetch();
            if ($user) {
                try { send_account_mail($user, 'reset'); }
                catch (AppError $e) { if ($e->errorCode !== 'RATE_LIMIT') throw $e; }
            }
            $result['message'] = 'If an account exists for this email, a password-reset link will arrive shortly.';
            break;
        case 'reservations':
            $admin = ($_GET['admin'] ?? '') === '1';
            $user = require_user($admin, $admin);
            $result['rows'] = bookings($user, $admin);
            break;
        case 'reserve': booking_create($data); break;
        case 'reservation-status': booking_change($data); break;
        case 'inventory': inventory_save($data); break;
        case 'inquiry':
            $user = require_user(); rate_limit('inquiry', 10, 3600, (string)$user['id']);
            $subject = text_field($data, 'subject', 100); $question = text_field($data, 'question', 1000);
            $allowed = array_merge(['General question / phone repair'], array_column(products(), 'name'));
            if (!in_array($subject, $allowed, true)) throw new AppError('VALIDATION', 'Choose a listed product or service.');
            query('INSERT INTO inquiries(id,user_id,subject,question,created_at) VALUES(?,?,?,?,?)', ['IQ-' . strtoupper(bin2hex(random_bytes(10))), $user['id'], $subject, $question, now_utc()]);
            break;
        case 'inquiries':
            $admin = ($_GET['admin'] ?? '') === '1'; $user = require_user($admin, $admin);
            $result['rows'] = query('SELECT q.id,q.subject,q.question,q.reply,u.name,u.phone AS contact,u.email FROM inquiries q JOIN users u ON q.user_id=u.id' . ($admin ? '' : ' WHERE q.user_id=?') . ' ORDER BY q.created_at DESC,q.id DESC', $admin ? [] : [$user['id']])->fetchAll();
            break;
        case 'reply':
            require_user(true, true); $id = text_field($data, 'id', 32); $reply = text_field($data, 'reply', 1000);
            if (!query('SELECT id FROM inquiries WHERE id=?', [$id])->fetch()) throw new AppError('NOT_FOUND', 'Inquiry not found.', 404);
            query('UPDATE inquiries SET reply=? WHERE id=?', [$reply, $id]);
            break;
        default: throw new AppError('NOT_FOUND', 'Unknown request.', 404);
    }
    echo json_encode(array_merge(['ok' => true, 'csrf' => csrf_token()], bootstrap(), $result), JSON_THROW_ON_ERROR);
} catch (Throwable $e) {
    if (db_has_transaction()) db()->rollBack();
    $known = $e instanceof AppError;
    http_response_code($known ? $e->status : 503);
    if (!$known) error_log('Abdel API error: ' . get_class($e));
    echo json_encode(['ok' => false, 'csrf' => csrf_token(), 'code' => $known ? $e->errorCode : 'SERVER_SETUP', 'message' => $known ? $e->getMessage() : 'The account server is unavailable. Check database setup in SETUP.md.']);
}
function db_has_transaction(): bool {
    try { return db()->inTransaction(); } catch (Throwable $e) { return false; }
}

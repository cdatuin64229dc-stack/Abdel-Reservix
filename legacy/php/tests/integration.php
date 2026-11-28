<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__) . '/backend/app.php';
if ((config()['environment'] ?? '') !== 'test' || db()->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'sqlite') throw new RuntimeException('Run only against an isolated test database.');
$checks = 0;
function check(bool $condition, string $message): void { global $checks; if (!$condition) throw new RuntimeException($message); $checks++; }
final class Client {
    public string $cookie = ''; public string $csrf = '';
    public function request(string $path, mixed $data = null, bool $csrf = true, bool $form = false): array {
        $headers = ['Connection: close'];
        if ($this->cookie) $headers[] = 'Cookie: ' . $this->cookie;
        if ($data !== null) {
            $headers[] = 'Content-Type: ' . ($form ? 'application/x-www-form-urlencoded' : 'application/json');
            if ($csrf) $headers[] = 'X-CSRF-Token: ' . $this->csrf;
        }
        $options = ['method' => $data === null ? 'GET' : 'POST', 'header' => implode("\r\n", $headers), 'ignore_errors' => true, 'timeout' => 25];
        if ($data !== null) $options['content'] = $form ? http_build_query($data) : json_encode($data);
        $body = file_get_contents('http://127.0.0.1:8989/' . $path, false, stream_context_create(['http' => $options]));
        if ($body === false) throw new RuntimeException('HTTP request failed: ' . $path);
        foreach ($http_response_header as $header) if (preg_match('/^Set-Cookie:\s*(abdel_session=[^;]+)/i', $header, $m)) $this->cookie = $m[1];
        preg_match('/\s(\d{3})\s/', $http_response_header[0], $status);
        $json = json_decode($body, true);
        if (isset($json['csrf'])) $this->csrf = $json['csrf'];
        return ['status' => (int)$status[1], 'data' => $json, 'body' => $body, 'headers' => $http_response_header];
    }
    public function api(string $action = 'bootstrap', mixed $data = null, bool $csrf = true): array { return $this->request('api.php?action=' . $action, $data, $csrf); }
}
function token_from_mail(string $email, string $purpose): string {
    $mailbox = getenv('ABDEL_TEST_MAILBOX');
    for ($attempt = 0; $attempt < 20; $attempt++) {
        $lines = is_file($mailbox) ? file($mailbox, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [];
        foreach (array_reverse($lines) as $line) {
            $message = json_decode($line, true)['message'];
            if (!str_contains($message, $email)) continue;
            if (stripos($message, 'Content-Transfer-Encoding: quoted-printable') !== false) $message = quoted_printable_decode($message);
            if (preg_match('~/' . ($purpose === 'verify' ? 'verify' : 'reset') . '\.php\?token=([a-f0-9]{64})~', $message, $m)) return $m[1];
        }
        usleep(50000);
    }
    throw new RuntimeException('No captured ' . $purpose . ' email for ' . $email);
}
function release_email_cooldown(int $userId): void {
    query('DELETE FROM rate_limits WHERE bucket=?', [hash('sha256', 'email-user|' . $userId . '|' . intdiv(time(), 60))]);
}
function register_client(Client $client, string $email, string $name): string {
    $client->api();
    $result = $client->api('register', ['email' => $email, 'name' => $name, 'phone' => '09000000000', 'password' => 'Correct-Horse-12345', 'role' => 'owner', 'verified' => true]);
    check($result['status'] === 200, 'Registration failed: ' . $result['body']);
    return token_from_mail($email, 'verify');
}
try {
    $anonymous = new Client();
    check($anonymous->api()['status'] === 200, 'Anonymous catalog failed.');
    check(count($anonymous->api()['data']['products']) === 8, 'Catalog must have eight products.');
    check($anonymous->api('reserve', [], false)['status'] === 403, 'CSRF must be required.');
    check($anonymous->api('reserve', [])['status'] === 401, 'Anonymous reservations must be denied.');
    check($anonymous->api('register')['status'] === 405, 'GET registration must be denied.');
    check($anonymous->api('register', ['email' => 'weak@example.test', 'name' => 'Weak', 'phone' => '09000000000', 'password' => 'short'])['status'] === 400, 'Weak password accepted.');
    check($anonymous->api('register', ['email' => 'weak-unicode@example.test', 'name' => 'Weak', 'phone' => '09000000000', 'password' => '漢字漢字'])['status'] === 400, 'A short multibyte password bypassed the minimum length.');
    $alice = new Client(); $token = register_client($alice, 'alice@example.test', 'Alice Customer');
    $record = query('SELECT * FROM users WHERE email=?', ['alice@example.test'])->fetch();
    check($record['role'] === 'customer' && $record['verified_at'] === null, 'Registration must ignore claimed verification and owner roles.');
    check($record['password_hash'] !== 'Correct-Horse-12345' && password_verify('Correct-Horse-12345', $record['password_hash']), 'Passwords must be hashed.');
    check(query('SELECT token_hash FROM email_tokens WHERE user_id=?', [$record['id']])->fetchColumn() === hash('sha256', $token), 'Verification token must be hashed at rest.');
    $login = $alice->api('login', ['email' => 'alice@example.test', 'password' => 'Correct-Horse-12345']);
    check($login['status'] === 200 && !$login['data']['user']['verified'], 'Unverified sign-in/resend flow failed.');
    check((bool)array_filter($login['headers'], fn($header) => stripos($header, 'Set-Cookie:') === 0 && stripos($header, 'HttpOnly') !== false && stripos($header, 'SameSite=Lax') !== false), 'Session cookie protections are missing.');
    check($alice->api('reserve', [])['status'] === 403, 'Unverified reservation accepted.');
    check($alice->api('inquiry', [])['status'] === 403, 'Unverified inquiry accepted.');
    check($alice->request('verify.php?token=invalid')['status'] === 400, 'Invalid verification link accepted.');
    check($alice->request('verify.php?token=' . $token)['status'] === 200, 'Email verification failed.');
    check($alice->request('verify.php?token=' . $token)['status'] === 400, 'Verification link was reused.');
    check($alice->api()['data']['user']['verified'], 'Verified state did not refresh.');
    $bob = new Client(); $oldToken = register_client($bob, 'bob@example.test', 'Bob Customer');
    $bobId = (int)query('SELECT id FROM users WHERE email=?', ['bob@example.test'])->fetchColumn();
    query('UPDATE email_tokens SET expires_at=? WHERE user_id=?', [time() - 1, $bobId]);
    check($bob->request('verify.php?token=' . $oldToken)['status'] === 400, 'Expired verification link accepted.');
    check($bob->api('login', ['email' => 'bob@example.test', 'password' => 'Correct-Horse-12345'])['status'] === 200, 'Bob login failed.');
    release_email_cooldown($bobId);
    check($bob->api('resend', [])['status'] === 200, 'Verification resend failed.');
    check($bob->api('resend', [])['status'] === 429, 'Email cooldown not enforced.');
    $bobToken = token_from_mail('bob@example.test', 'verify');
    check($bobToken !== $oldToken && $bob->request('verify.php?token=' . $bobToken)['status'] === 200, 'Fresh verification link failed.');
    $owner = new Client(); $ownerToken = register_client($owner, 'owner@example.test', 'Store Owner');
    check($owner->request('verify.php?token=' . $ownerToken)['status'] === 200, 'Owner inbox verification failed.');
    query("UPDATE users SET role='owner',session_version=session_version+1 WHERE email=?", ['owner@example.test']);
    check($owner->api('login', ['email' => 'owner@example.test', 'password' => 'Correct-Horse-12345'])['status'] === 200, 'Owner sign in failed.');
    $pickup = (new DateTimeImmutable('tomorrow', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    $booking = ['item' => 1, 'quantity' => 2, 'pickup' => $pickup, 'quotedPrice' => 850, 'customer' => 'Impersonated Owner'];
    check($alice->api('reserve', array_merge($booking, ['quotedPrice' => 1]))['status'] === 409, 'Price tampering accepted.');
    check($alice->api('reserve', array_merge($booking, ['quantity' => 11]))['status'] === 400, 'Oversize quantity accepted.');
    check($alice->api('reserve', array_merge($booking, ['pickup' => '2000-01-01']))['status'] === 400, 'Past pickup date accepted.');
    check($alice->api('reserve', $booking)['status'] === 200, 'Verified reservation failed.');
    $rows = $alice->api('reservations')['data']['rows']; $id = $rows[0]['id'];
    check($rows[0]['customer'] === 'Alice Customer' && $rows[0]['unitPrice'] === 850, 'Booking must use server account and price.');
    check(count($bob->api('reservations')['data']['rows']) === 0, 'Customers can see another account\'s reservations.');
    check($bob->api('reservation-status', ['id' => $id, 'status' => 'Cancelled'])['status'] === 404, 'Another customer cancelled Alice\'s booking.');
    check($bob->api('reservations&admin=1')['status'] === 403, 'Customer read owner dashboard.');
    check($bob->api('inventory', ['products' => []])['status'] === 403, 'Customer edited inventory.');
    check($bob->api('reserve', array_merge($booking, ['quantity' => 9]))['status'] === 409, 'Overselling accepted.');
    check($bob->api('reserve', array_merge($booking, ['quantity' => 1]))['status'] === 200, 'Second customer reservation failed.');
    $bobBooking = $bob->api('reservations')['data']['rows'][0]['id'];
    check($bob->api('reservation-status', ['id' => $bobBooking, 'status' => 'Approved'])['status'] === 409, 'Customer approved own booking.');
    check(count($owner->api('reservations&admin=1')['data']['rows']) === 2, 'Owner cannot review all customers.');
    check($owner->api('reservation-status', ['id' => $id, 'status' => 'Approved'])['status'] === 200, 'Owner approval failed.');
    check($owner->api('reservation-status', ['id' => $id, 'status' => 'Collected'])['status'] === 200, 'Collection failed.');
    check($owner->api('reservation-status', ['id' => $id, 'status' => 'Rejected'])['status'] === 409, 'Invalid status transition accepted.');
    check($bob->api('reservation-status', ['id' => $bobBooking, 'status' => 'Cancelled'])['status'] === 200, 'Own cancellation failed.');
    check($bob->api()['data']['products'][0]['remaining'] === 8, 'Stock release failed.');
    $inventory = $owner->api()['data']['products']; $inventory[0]['stock'] = 1;
    check($owner->api('inventory', ['products' => $inventory])['status'] === 409, 'Stock below collected units accepted.');
    for ($i = 0; $i < 5; $i++) check($alice->api('reserve', ['item' => 2, 'quantity' => 1, 'pickup' => $pickup, 'quotedPrice' => 350])['status'] === 200, 'Active booking setup failed.');
    check($alice->api('reserve', ['item' => 2, 'quantity' => 1, 'pickup' => $pickup, 'quotedPrice' => 350])['data']['code'] === 'ACTIVE_LIMIT', 'Five-active-reservation limit not enforced.');
    check($alice->api('inquiry', ['subject' => 'Bluetooth Speaker', 'question' => '<script>alert(1)</script> Can I check the item?'])['status'] === 200, 'Inquiry failed.');
    check(count($bob->api('inquiries')['data']['rows']) === 0, 'Inquiry privacy failed.');
    $questionId = $owner->api('inquiries&admin=1')['data']['rows'][0]['id'];
    check($bob->api('reply', ['id' => $questionId, 'reply' => 'Impersonated owner'])['status'] === 403, 'Customer replied as owner.');
    check($owner->api('reply', ['id' => $questionId, 'reply' => 'Yes, inspect it during pickup.'])['status'] === 200, 'Owner reply failed.');
    check($alice->api('inquiries')['data']['rows'][0]['reply'] === 'Yes, inspect it during pickup.', 'Customer cannot read reply.');
    release_email_cooldown((int)$record['id']);
    check($alice->api('forgot', ['email' => 'alice@example.test'])['status'] === 200, 'Password-reset email failed.');
    $reset = token_from_mail('alice@example.test', 'reset');
    $resetPage = $alice->request('reset.php?token=' . $reset);
    check($resetPage['status'] === 200, 'Reset page failed.');
    preg_match('/name="csrf" value="([a-f0-9]{64})"/', $resetPage['body'], $formCsrf);
    check($alice->request('reset.php', ['token' => $reset, 'csrf' => 'wrong', 'password' => 'New-Correct-Password-2026', 'confirm' => 'New-Correct-Password-2026'], false, true)['status'] === 403, 'Reset CSRF missing.');
    check($alice->request('reset.php', ['token' => $reset, 'csrf' => $formCsrf[1], 'password' => 'New-Correct-Password-2026', 'confirm' => 'New-Correct-Password-2026'], false, true)['status'] === 200, 'Password reset failed.');
    check($alice->api()['data']['user'] === null, 'Password reset failed to revoke previous sessions.');
    check($alice->request('reset.php?token=' . $reset)['status'] === 400, 'Reset link reused.');
    check($alice->api('login', ['email' => 'alice@example.test', 'password' => 'Correct-Horse-12345'])['status'] === 401, 'Old password still works.');
    check($alice->api('login', ['email' => 'alice@example.test', 'password' => 'New-Correct-Password-2026'])['status'] === 200, 'New password failed.');
    $oldCookie = $alice->cookie;
    check($alice->api('logout', [])['status'] === 200, 'Sign out failed.');
    $replay = new Client(); $replay->cookie = $oldCookie;
    check($replay->api()['data']['user'] === null, 'Logged-out session was reused.');
    for ($i = 0; $i < 12; $i++) $limited = $anonymous->api('login', ['email' => 'missing@example.test', 'password' => 'Incorrect-Password-123']);
    check($limited['status'] === 429, 'Login throttling missing.');
    echo "Passed $checks account/API checks. Email delivery was captured locally; no external messages were sent.\n";
} catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }

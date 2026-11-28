<?php
declare(strict_types=1);

function bookings(array $user, bool $admin): array {
    $rows = query('SELECT r.*,u.email FROM reservations r JOIN users u ON r.user_id=u.id' . ($admin ? '' : ' WHERE r.user_id=?') . ' ORDER BY r.created_at DESC,r.id DESC', $admin ? [] : [$user['id']])->fetchAll();
    return array_map(function ($r) { $r['item'] = (int)$r['item']; $r['quantity'] = (int)$r['quantity']; $r['unitPrice'] = (float)$r['unit_price']; unset($r['unit_price'], $r['user_id']); return $r; }, $rows);
}

function booking_create(array $data): void {
    $user = require_user();
    rate_limit('reservation', 10, 3600, (string)$user['id']);
    $id = filter_var($data['item'] ?? null, FILTER_VALIDATE_INT);
    $quantity = filter_var($data['quantity'] ?? null, FILTER_VALIDATE_INT);
    $quotedPrice = $data['quotedPrice'] ?? null;
    if (!is_numeric($quotedPrice) || !is_finite((float)$quotedPrice)) throw new AppError('VALIDATION', 'Refresh the product price and try again.');
    $pickup = text_field($data, 'pickup', 10);
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $pickup, new DateTimeZone(config()['timezone'] ?? 'Asia/Manila'));
    $today = new DateTimeImmutable('today', new DateTimeZone(config()['timezone'] ?? 'Asia/Manila'));
    if (!$id || !$quantity || $quantity < 1 || $quantity > 10 || !$date || $date->format('Y-m-d') !== $pickup || $date < $today || $date > $today->modify('+90 days')) throw new AppError('VALIDATION', 'Choose 1–10 units and a pickup date within the next 90 days.');
    transact(function () use ($user, $id, $quantity, $pickup, $quotedPrice) {
        query('SELECT id FROM users WHERE id=?' . lock_sql(), [$user['id']]);
        $active = query("SELECT COUNT(*) FROM reservations WHERE user_id=? AND status IN ('Pending','Approved')", [$user['id']])->fetchColumn();
        if ((int)$active >= 5) throw new AppError('ACTIVE_LIMIT', 'You can have up to five active reservations. Collect or cancel an existing request first.');
        $product = query('SELECT * FROM products WHERE id=?' . lock_sql(), [$id])->fetch();
        if (!$product || !$product['available'] || $quantity > (int)$product['stock'] - used_stock($id)) throw new AppError('STOCK_CHANGED', 'There is not enough stock for this request. Refresh the product and try again.', 409);
        if (round((float)$quotedPrice * 100) !== round((float)$product['price'] * 100)) throw new AppError('PRICE_CHANGED', 'The price changed. Reopen the product and check its current price before reserving.', 409);
        query('INSERT INTO reservations(id,user_id,item,customer,phone,quantity,pickup,unit_price,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)', ['AD-' . strtoupper(bin2hex(random_bytes(10))), $user['id'], $id, $user['name'], $user['phone'], $quantity, $pickup, $product['price'], 'Pending', now_utc()]);
    });
}

function booking_change(array $data): void {
    $user = require_user();
    $id = text_field($data, 'id', 32); $status = text_field($data, 'status', 12);
    transact(function () use ($user, $id, $status) {
        $row = query('SELECT * FROM reservations WHERE id=?' . lock_sql(), [$id])->fetch();
        if (!$row || ($user['role'] !== 'owner' && (int)$row['user_id'] !== $user['id'])) throw new AppError('NOT_FOUND', 'Reservation not found.', 404);
        $allowed = $status === 'Cancelled' && in_array($row['status'], ['Pending','Approved'], true);
        if ($user['role'] === 'owner') $allowed = $allowed || ($row['status'] === 'Pending' && in_array($status, ['Approved','Rejected'], true)) || ($row['status'] === 'Approved' && $status === 'Collected');
        if (!$allowed) throw new AppError('STATUS', 'This reservation cannot be changed to that status.', 409);
        query('UPDATE reservations SET status=? WHERE id=?', [$status, $id]);
    });
}

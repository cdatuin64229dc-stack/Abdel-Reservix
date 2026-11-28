<?php
declare(strict_types=1);

function used_stock(int $id): int {
    if (db()->inTransaction() && db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
        $rows = query("SELECT quantity FROM reservations WHERE item=? AND status IN ('Pending','Approved','Collected') FOR UPDATE", [$id])->fetchAll();
        return (int)array_sum(array_column($rows, 'quantity'));
    }
    return (int)query("SELECT COALESCE(SUM(quantity),0) FROM reservations WHERE item=? AND status IN ('Pending','Approved','Collected')", [$id])->fetchColumn();
}

function products(): array {
    $rows = query("SELECT p.*,COALESCE(r.used,0) AS used FROM products p LEFT JOIN (SELECT item,SUM(quantity) AS used FROM reservations WHERE status IN ('Pending','Approved','Collected') GROUP BY item) r ON p.id=r.item ORDER BY p.id")->fetchAll();
    return array_map(function ($p) {
        foreach (['id','stock','used'] as $key) $p[$key] = (int)$p[$key];
        $p['available'] = (bool)$p['available']; $p['price'] = (float)$p['price'];
        $p['remaining'] = max(0, $p['stock'] - $p['used']); return $p;
    }, $rows);
}

function inventory_save(array $data): void {
    require_user(true, true);
    $rows = $data['products'] ?? null;
    if (!is_array($rows) || count($rows) !== count(products())) throw new AppError('VALIDATION', 'Submit the complete product inventory.');
    foreach ($rows as $row) if (!is_array($row)) throw new AppError('VALIDATION', 'Invalid product inventory.');
    usort($rows, fn($a, $b) => ($a['id'] ?? 0) <=> ($b['id'] ?? 0));
    transact(function () use ($rows) {
        $seen = [];
        foreach ($rows as $p) {
            if (!is_array($p)) throw new AppError('VALIDATION', 'Invalid product inventory.');
            $id = filter_var($p['id'] ?? null, FILTER_VALIDATE_INT);
            $stock = filter_var($p['stock'] ?? null, FILTER_VALIDATE_INT);
            $price = $p['price'] ?? null;
            if (!$id || isset($seen[$id]) || $stock === false || $stock < 0 || $stock > 1000000 || !is_numeric($price) || !is_finite((float)$price) || $price <= 0 || $price > 1000000 || !is_bool($p['available'] ?? null)) throw new AppError('VALIDATION', 'Enter valid stock quantities, prices, and availability.');
            $seen[$id] = true;
            $product = query('SELECT id FROM products WHERE id=?' . lock_sql(), [$id])->fetch();
            if (!$product || $stock < used_stock($id)) throw new AppError('STOCK_CHANGED', 'Stock cannot be lower than reserved and collected units.', 409);
            query('UPDATE products SET stock=?,price=?,available=? WHERE id=?', [$stock, round((float)$price, 2), (int)$p['available'], $id]);
        }
    });
}

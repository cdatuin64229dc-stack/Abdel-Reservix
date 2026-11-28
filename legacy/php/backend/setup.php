<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/app.php';
try {
    if (($argv[1] ?? '') === 'owner') {
        $email = strtolower($argv[2] ?? '');
        $user = query('SELECT id,verified_at FROM users WHERE email=?', [$email])->fetch();
        if (!$user || !$user['verified_at']) throw new RuntimeException('Create the account and verify its email before assigning the owner role.');
        query("UPDATE users SET role='owner',session_version=session_version+1 WHERE id=?", [$user['id']]);
        echo "Owner access granted. Sign in again to refresh your permissions.\n";
        exit;
    }
    $schema = file_get_contents(__DIR__ . '/schema.sql');
    $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    if ($sqlite) $schema = str_replace(['AUTO_INCREMENT', ' ENGINE=InnoDB'], ['AUTOINCREMENT', ''], $schema);
    foreach (explode(';', $schema) as $sql) if (trim($sql)) db()->exec($sql);
    $products = [
        [1,'Bluetooth Speaker','Audio','Portable audio for everyday listening.',850,10,1],
        [2,'Solar Light Bulb','Lighting','A lighting option for home and outdoor use.',350,10,1],
        [3,'Rechargeable Flashlight','Lighting','Portable lighting for work and travel.',280,10,1],
        [4,'Phone Accessories','Accessories','Explore accessories for your mobile phone.',150,10,1],
        [5,'Mobile Phone','Phones','Stay connected with an everyday phone.',4500,10,1],
        [6,'AM/FM Radio','Audio','Listen to music, local news, and updates.',650,10,1],
        [7,'Rechargeable Headlight','Lighting','Hands-free lighting for outdoor tasks.',320,0,0],
        [8,'Diving Light','Lighting','Explore lighting equipment for diving.',780,10,1],
    ];
    foreach ($products as $p) query(($sqlite ? 'INSERT OR IGNORE' : 'INSERT IGNORE') . ' INTO products(id,name,category,description,price,stock,available) VALUES(?,?,?,?,?,?,?)', $p);
    echo "Database tables and sample catalog are ready. Existing prices, stock, and accounts were preserved.\n";
} catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }


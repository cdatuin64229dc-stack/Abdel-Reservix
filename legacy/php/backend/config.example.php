<?php
return [
    'environment' => 'production',
    'app_url' => 'http://localhost/abdel',
    'timezone' => 'Asia/Manila',
    'database' => [
        'driver' => 'mysql',
        'host' => '127.0.0.1',
        'port' => 3306,
        'name' => 'abdel_inventory',
        'username' => 'abdel_app',
        'password' => getenv('ABDEL_DB_PASSWORD') ?: '',
    ],
    'smtp' => [
        'host' => 'smtp.gmail.com',
        'port' => 587,
        'encryption' => 'tls',
        'auth' => true,
        'username' => getenv('ABDEL_SMTP_USERNAME') ?: '',
        'password' => getenv('ABDEL_SMTP_PASSWORD') ?: '',
        'from_email' => getenv('ABDEL_SMTP_USERNAME') ?: '',
        'from_name' => 'Abdel Dry Goods',
    ],
];


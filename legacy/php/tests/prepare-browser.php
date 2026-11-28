<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__) . '/backend/app.php';
if ((config()['environment'] ?? '') !== 'test' || db()->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'sqlite') throw new RuntimeException('Only use an isolated browser-test database.');
query('DELETE FROM reservations'); query('DELETE FROM inquiries'); query('DELETE FROM rate_limits');
echo "Isolated browser fixtures are ready.\n";

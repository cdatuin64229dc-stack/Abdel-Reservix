<?php
declare(strict_types=1);

function config(): array {
    static $config;
    if ($config !== null) return $config;
    $path = getenv('ABDEL_CONFIG_FILE') ?: __DIR__ . '/config.php';
    if (!is_file($path)) throw new AppError('SERVER_SETUP', 'Account server setup is required. Follow SETUP.md to configure the database and verification email.', 503);
    $config = require $path;
    if (!is_array($config)) throw new RuntimeException('Invalid server configuration.');
    $url = parse_url($config['app_url'] ?? '');
    if (!$url || empty($url['host']) || isset($url['user']) || isset($url['pass']) || isset($url['query']) || isset($url['fragment']) ||
        !in_array($url['scheme'] ?? '', ['http', 'https'], true) ||
        (($url['scheme'] ?? '') !== 'https' && !in_array($url['host'], ['localhost', '127.0.0.1', '[::1]'], true))) {
        throw new RuntimeException('Use an HTTPS app_url, or localhost for local development.');
    }
    return $config;
}

<?php
declare(strict_types=1);

final class AppError extends RuntimeException {
    public function __construct(public string $errorCode, string $message, public int $status = 400) {
        parent::__construct($message);
    }
}

function now_utc(): string { return gmdate('Y-m-d H:i:s'); }

function h(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

function text_field(array $data, string $key, int $max, int $min = 1): string {
    $value = $data[$key] ?? '';
    if (!is_string($value)) throw new AppError('VALIDATION', 'Invalid ' . $key . '.');
    $value = trim($value);
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    if ($length < $min || $length > $max || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $value)) throw new AppError('VALIDATION', 'Enter a valid ' . $key . '.');
    return $value;
}

function email_field(array $data): string {
    $email = strtolower(text_field($data, 'email', 254));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new AppError('VALIDATION', 'Enter a valid email address.');
    return $email;
}

function valid_password(mixed $password): string {
    if (!is_string($password) || strlen($password) > 72 || str_contains($password, "\0") || preg_match_all('/./us', $password) < 12) {
        throw new AppError('VALIDATION', 'Use at least 12 characters and no more than 72 bytes for your password.');
    }
    return $password;
}

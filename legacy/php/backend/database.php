<?php
declare(strict_types=1);

function db(): PDO {
    static $db;
    if ($db) return $db;
    $c = config()['database'];
    if (($c['driver'] ?? 'mysql') === 'sqlite') {
        $db = new PDO('sqlite:' . $c['path']);
        $db->exec('PRAGMA foreign_keys=ON');
        $db->exec('PRAGMA busy_timeout=5000');
    } else {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], $c['port'] ?? 3306, $c['name']);
        $db = new PDO($dsn, $c['username'], $c['password'], [PDO::ATTR_EMULATE_PREPARES => false]);
    }
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    return $db;
}

function query(string $sql, array $params = []): PDOStatement {
    $statement = db()->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function lock_sql(): string { return db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : ''; }

function transact(callable $operation): mixed {
    db()->beginTransaction();
    try { $result = $operation(); db()->commit(); return $result; }
    catch (Throwable $e) { if (db()->inTransaction()) db()->rollBack(); throw $e; }
}

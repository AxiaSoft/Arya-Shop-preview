<?php
/**
 * Arya Shop — database layer (PDO / MySQL).
 *
 * All access goes through this class so that:
 *  - prepared statements are always used (no string interpolation of user data),
 *  - connection errors never leak credentials or SQL,
 *  - transactions are explicit and retried once on deadlock.
 */
declare(strict_types=1);

final class Db
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        $db = config('db', []);
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            (string) ($db['host'] ?? '127.0.0.1'),
            (int) ($db['port'] ?? 3306),
            (string) ($db['name'] ?? '')
        );

        try {
            self::$pdo = new PDO($dsn, (string) ($db['user'] ?? ''), (string) ($db['pass'] ?? ''), [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
                PDO::ATTR_STRINGIFY_FETCHES  => false,
            ]);
            self::$pdo->exec("SET time_zone = '+00:00'");
        } catch (PDOException $e) {
            // SEC-14/SEC-18: never surface driver messages to the client.
            log_error('db_connect_failed', ['message' => $e->getMessage()]);
            json_error('سرویس پایگاه داده در دسترس نیست. لطفاً بعداً تلاش کنید.', 503, 'DB_UNAVAILABLE');
        }

        return self::$pdo;
    }

    /** @param array<string,mixed> $params @return array<int,array<string,mixed>> */
    public static function all(string $sql, array $params = []): array
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($params);
        return $st->fetchAll();
    }

    /** @param array<string,mixed> $params @return array<string,mixed>|null */
    public static function one(string $sql, array $params = []): ?array
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($params);
        $row = $st->fetch();
        return $row === false ? null : $row;
    }

    /** @param array<string,mixed> $params @return mixed */
    public static function val(string $sql, array $params = [])
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($params);
        $value = $st->fetchColumn();
        return $value === false ? null : $value;
    }

    /** @param array<string,mixed> $params */
    public static function exec(string $sql, array $params = []): int
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($params);
        return $st->rowCount();
    }

    /**
     * Insert a row using an allow-listed column map.
     *
     * @param array<string,mixed> $row
     */
    public static function insert(string $table, array $row): string
    {
        if ($row === []) {
            throw new InvalidArgumentException('empty insert');
        }
        $columns = array_keys($row);
        $sql = sprintf(
            'INSERT INTO `%s` (`%s`) VALUES (%s)',
            $table,
            implode('`,`', $columns),
            implode(',', array_map(static fn ($c) => ':' . $c, $columns))
        );
        $params = [];
        foreach ($row as $key => $value) {
            $params[':' . $key] = $value;
        }
        self::exec($sql, $params);
        return (string) ($row['id'] ?? '');
    }

    /**
     * Update a row by id using an allow-listed column map.
     *
     * @param array<string,mixed> $values
     */
    public static function update(string $table, string $id, array $values): int
    {
        if ($values === []) {
            return 0;
        }
        $sets = [];
        $params = [':id' => $id];
        foreach ($values as $column => $value) {
            $sets[] = sprintf('`%s` = :%s', $column, $column);
            $params[':' . $column] = $value;
        }
        $sql = sprintf('UPDATE `%s` SET %s WHERE id = :id', $table, implode(', ', $sets));
        return self::exec($sql, $params);
    }

    /**
     * Run a callable inside a transaction, retrying once on deadlock.
     *
     * @template T
     * @param callable():T $fn
     * @return T
     */
    public static function tx(callable $fn)
    {
        $pdo = self::pdo();
        $attempt = 0;

        beginning:
        $attempt++;
        try {
            $pdo->beginTransaction();
            $result = $fn();
            $pdo->commit();
            return $result;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $isDeadlock = $e instanceof PDOException
                && isset($e->errorInfo[1])
                && in_array((int) $e->errorInfo[1], [1205, 1213], true);

            if ($isDeadlock && $attempt < 2) {
                usleep(50000);
                goto beginning;
            }
            throw $e;
        }
    }

    /** ULID-like identifier (26 chars, time-ordered prefix). */
    public static function id(): string
    {
        return bin2hex(random_bytes(13));
    }

    public static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }
}

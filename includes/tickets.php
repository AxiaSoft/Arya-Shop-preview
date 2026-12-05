<?php
/**
 * Arya Shop — support tickets.
 *
 * Tickets used to live only in the customer's browser (localStorage), so the
 * "support" tab in the admin panel never received anything. Everything here is
 * stored in MySQL and every read is scoped to the owner or an admin.
 */
declare(strict_types=1);

require_once __DIR__ . '/compat.php';

final class Tickets
{
    private const STATUSES = ['open', 'answered', 'closed'];
    private const MAX_MESSAGE = 5000;

    /** @param array<string,mixed> $in */
    public static function create(array $in): array
    {
        $user = Auth::requireUser();
        RateLimit::guard('ticket_create', (string) $user['id'], 5, 3600, 'تعداد تیکت‌های ارسالی بیش از حد مجاز است. بعداً تلاش کنید.');

        $subject = V::str($in, 'subject', 3, 500, 'موضوع');
        $message = V::str($in, 'message', 3, self::MAX_MESSAGE, 'متن پیام');
        $priority = ($in['priority'] ?? 'normal') === 'urgent' ? 'urgent' : 'normal';

        $ticketId = Db::tx(function () use ($user, $subject, $message, $priority): string {
            $id = Db::id();
            Db::insert('tickets', [
                'id' => $id,
                'user_id' => (string) $user['id'],
                'user_phone' => (string) ($user['phone'] ?? ''),
                'user_name' => (string) ($user['name'] ?? ''),
                'subject' => $subject,
                'status' => 'open',
                'priority' => $priority,
                'created_at' => Db::now(),
                'updated_at' => Db::now(),
            ]);
            Db::insert('ticket_messages', [
                'id' => Db::id(),
                'ticket_id' => $id,
                'author_type' => 'user',
                'author_id' => (string) $user['id'],
                'body' => $message,
                'created_at' => Db::now(),
            ]);
            return $id;
        });

        Security::audit('ticket_created', 'ticket', $ticketId);
        Notifier::sendTicketUpdate($user, $ticketId, 'ثبت شد و در انتظار پاسخ است');

        return ['ticket' => self::present(self::row($ticketId))];
    }

    /** Tickets of the signed-in user. */
    public static function mine(): array
    {
        $user = Auth::requireUser();
        $rows = Db::all(
            'SELECT * FROM tickets WHERE user_id = :uid ORDER BY created_at DESC LIMIT 50',
            [':uid' => $user['id']]
        );
        return ['tickets' => array_map([self::class, 'present'], $rows)];
    }

    /** @param array<string,mixed> $in */
    public static function get(array $in): array
    {
        $id = V::str($in, 'id', 6, 64, 'شناسه تیکت');
        return ['ticket' => self::present(self::loadForActor($id))];
    }

    /** @param array<string,mixed> $in */
    public static function reply(array $in): array
    {
        $id = V::str($in, 'id', 6, 64, 'شناسه تیکت');
        $body = V::str($in, 'message', 1, self::MAX_MESSAGE, 'متن پیام');
        RateLimit::guard('ticket_reply', $id, 20, 600, 'تعداد پیام‌ها بیش از حد مجاز است.');

        $admin = Auth::admin();
        $ticket = self::loadForActor($id, $admin);
        $isAdmin = $admin !== null;

        if ($ticket['status'] === 'closed' && !$isAdmin) {
            json_error('این تیکت بسته شده است.', 409, 'TICKET_CLOSED');
        }

        $authorId = '';
        if ($isAdmin) {
            $authorId = (string) $admin['id'];
        } else {
            $currentUser = Auth::requireUser();
            $authorId = (string) $currentUser['id'];
        }

        Db::insert('ticket_messages', [
            'id' => Db::id(),
            'ticket_id' => $id,
            'author_type' => $isAdmin ? 'admin' : 'user',
            'author_id' => $authorId,
            'body' => $body,
            'created_at' => Db::now(),
        ]);

        Db::update('tickets', $id, [
            'status' => $isAdmin ? 'answered' : 'open',
            'updated_at' => Db::now(),
        ]);

        if ($isAdmin) {
            $owner = self::owner($ticket);
            if ($owner !== null) {
                Notifier::sendTicketUpdate($owner, $id, 'پاسخ جدیدی از طرف پشتیبانی ثبت شد');
            }
        }

        return ['ticket' => self::present(self::row($id))];
    }

    /** @param array<string,mixed> $in */
    public static function close(array $in): array
    {
        $id = V::str($in, 'id', 6, 64, 'شناسه تیکت');
        $admin = Auth::admin();
        $ticket = self::loadForActor($id, $admin);

        $status = $admin !== null ? (($in['status'] ?? 'closed') === 'open' ? 'open' : 'closed') : 'closed';
        Db::update('tickets', $id, ['status' => $status, 'updated_at' => Db::now()]);
        Security::audit('ticket_status', 'ticket', $id, ['status' => $status]);

        return ['ticket' => self::present(self::row($id))];
    }

    /** @param array<string,mixed> $in */
    public static function adminList(array $in): array
    {
        Auth::requireAdmin();
        $status = (string) ($in['status'] ?? '');
        $priority = (string) ($in['priority'] ?? '');

        $sql = 'SELECT * FROM tickets WHERE 1 = 1';
        $params = [];
        if (in_array($status, self::STATUSES, true)) {
            $sql .= ' AND status = :status';
            $params[':status'] = $status;
        }
        if (in_array($priority, ['normal', 'urgent'], true)) {
            $sql .= ' AND priority = :priority';
            $params[':priority'] = $priority;
        }
        $sql .= ' ORDER BY (priority = "urgent" AND status <> "closed") DESC, created_at DESC LIMIT 200';

        $rows = Db::all($sql, $params);
        if ($rows === []) {
            return ['tickets' => []];
        }

        $threads = self::messagesFor(array_map(static fn (array $r): string => (string) $r['id'], $rows));

        return [
            'tickets' => array_map(
                static fn (array $r): array => self::present($r, $threads[(string) $r['id']] ?? []),
                $rows
            ),
        ];
    }

    // ── Internals ───────────────────────────────────────────────────────────

    /** @return array<string,mixed> */
    private static function row(string $id): array
    {
        $row = Db::one('SELECT * FROM tickets WHERE id = :id LIMIT 1', [':id' => $id]);
        if ($row === null) {
            json_error('تیکت یافت نشد.', 404, 'TICKET_NOT_FOUND');
        }
        return $row;
    }

    /**
     * Loads a ticket and enforces that the actor may see it.
     *
     * @param array<string,mixed>|null $admin
     * @return array<string,mixed>
     */
    private static function loadForActor(string $id, ?array $admin = null): array
    {
        $ticket = self::row($id);
        if ($admin !== null) {
            return $ticket;
        }
        $user = Auth::requireUser();
        if ((string) ($ticket['user_id'] ?? '') !== (string) $user['id']) {
            json_error('تیکت یافت نشد.', 404, 'TICKET_NOT_FOUND');
        }
        return $ticket;
    }

    /** @return array<string,mixed>|null */
    private static function owner(array $ticket): ?array
    {
        if (empty($ticket['user_id'])) {
            return null;
        }
        return Db::one('SELECT id, name, email, phone FROM users WHERE id = :id LIMIT 1', [':id' => $ticket['user_id']]);
    }

    /** @return array<int,array<string,mixed>> */
    private static function messages(string $ticketId): array
    {
        $rows = Db::all(
            'SELECT id, author_type, body, created_at FROM ticket_messages WHERE ticket_id = :id ORDER BY created_at ASC, id ASC',
            [':id' => $ticketId]
        );
        return array_map(static function (array $row): array {
            return [
                'id' => (string) $row['id'],
                'from' => (string) $row['author_type'] === 'admin' ? 'admin' : 'user',
                'text' => (string) $row['body'],
                'at' => (string) $row['created_at'],
            ];
        }, $rows);
    }

    /**
     * Loads the threads of many tickets in a single query (admin list).
     *
     * @param array<int,string> $ids
     * @return array<string,array<int,array<string,mixed>>> ticket id => messages
     */
    private static function messagesFor(array $ids): array
    {
        $ids = array_values(array_unique(array_filter($ids, static fn (string $id): bool => $id !== '')));
        if ($ids === []) {
            return [];
        }

        $params = [];
        $placeholders = [];
        foreach ($ids as $i => $id) {
            $key = ':t' . $i;
            $placeholders[] = $key;
            $params[$key] = $id;
        }

        $rows = Db::all(
            'SELECT ticket_id, id, author_type, body, created_at FROM ticket_messages'
            . ' WHERE ticket_id IN (' . implode(', ', $placeholders) . ')'
            . ' ORDER BY created_at ASC, id ASC',
            $params
        );

        $grouped = [];
        foreach ($rows as $row) {
            $grouped[(string) $row['ticket_id']][] = [
                'id' => (string) $row['id'],
                'from' => (string) $row['author_type'] === 'admin' ? 'admin' : 'user',
                'text' => (string) $row['body'],
                'at' => (string) $row['created_at'],
            ];
        }
        return $grouped;
    }

    /**
     * @param array<string,mixed> $row
     * @param array<int,array<string,mixed>>|null $messages pre-loaded thread (avoids N+1)
     * @return array<string,mixed>
     */
    private static function present(array $row, ?array $messages = null): array
    {
        $labels = ['open' => 'باز', 'answered' => 'پاسخ داده شده', 'closed' => 'بسته'];
        $status = (string) ($row['status'] ?? 'open');

        return [
            'id' => (string) $row['id'],
            'subject' => (string) ($row['subject'] ?? ''),
            'status' => $status,
            'statusLabel' => $labels[$status] ?? $status,
            'priority' => (string) ($row['priority'] ?? 'normal'),
            'user_name' => (string) ($row['user_name'] ?? ''),
            'user_phone' => (string) ($row['user_phone'] ?? ''),
            'messages' => $messages ?? self::messages((string) $row['id']),
            'created_at' => $row['created_at'] ?? null,
            'updated_at' => $row['updated_at'] ?? null,
        ];
    }
}

<?php
/**
 * Arya Shop — catalogue (products & categories).
 *
 * Public reads are paginated and expose only published, customer-safe fields
 * (SEC-01). Writes require an authenticated admin.
 */
declare(strict_types=1);

final class Catalog
{
    /** @param array<string,mixed> $in */
    public static function products(array $in): array
    {
        $limit = min(50, max(1, (int) ($in['limit'] ?? 24)));
        $offset = max(0, (int) ($in['offset'] ?? 0));
        $where = ["status = 'published'"];
        $params = [];

        $category = trim((string) ($in['category'] ?? ''));
        if ($category !== '') {
            $where[] = 'category = :category';
            $params[':category'] = $category;
        }

        $search = trim((string) ($in['search'] ?? ''));
        if ($search !== '') {
            $where[] = '(title LIKE :q OR description LIKE :q2)';
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], $search) . '%';
            $params[':q'] = $like;
            $params[':q2'] = $like;
        }

        $sqlWhere = implode(' AND ', $where);
        $rows = Db::all(
            "SELECT id, title, category, price, original_price, stock, image, slug, rating, sales, created_at
             FROM products WHERE {$sqlWhere} ORDER BY created_at DESC LIMIT {$limit} OFFSET {$offset}",
            $params
        );
        $total = (int) Db::val("SELECT COUNT(*) FROM products WHERE {$sqlWhere}", $params);

        return [
            'products' => array_map([self::class, 'publicProduct'], $rows),
            'total' => $total,
            'limit' => $limit,
            'offset' => $offset,
        ];
    }

    /** @param array<string,mixed> $in */
    public static function product(array $in): array
    {
        $key = trim((string) ($in['id'] ?? $in['slug'] ?? ''));
        if ($key === '') {
            throw new ValidationError('id', 'شناسه محصول الزامی است.');
        }
        $row = Db::one(
            "SELECT * FROM products WHERE (id = :k OR slug = :k2) AND status = 'published' LIMIT 1",
            [':k' => $key, ':k2' => $key]
        );
        if ($row === null) {
            json_error('محصول یافت نشد.', 404, 'NOT_FOUND');
        }
        $product = self::publicProduct($row);
        $product['description'] = (string) ($row['description'] ?? '');
        $product['article'] = (string) ($row['article'] ?? '');
        $product['images'] = self::decodeList($row['images'] ?? null);
        $product['videos'] = self::decodeList($row['videos'] ?? null);
        return ['product' => $product];
    }

    /** @return array<string,mixed> */
    public static function categories(): array
    {
        $rows = Db::all('SELECT id, title, icon, slug, sort_order FROM categories ORDER BY sort_order ASC, title ASC');
        return ['categories' => $rows];
    }

    // ── Admin writes ────────────────────────────────────────────────────────

    /** @param array<string,mixed> $in */
    public static function saveProduct(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);

        $id = trim((string) ($in['id'] ?? ''));
        $existing = null;
        if ($id !== '') {
            $existing = Db::one('SELECT * FROM products WHERE id = :id LIMIT 1', [':id' => $id]);
        }

        $title = V::str($in, 'title', 2, 500, 'عنوان محصول');
        $price = V::int($in, 'price', 0, 1_000_000_000_000, 'قیمت');
        $originalPrice = (int) ($in['original_price'] ?? 0);
        if ($originalPrice < 0 || $originalPrice > 1_000_000_000_000) {
            throw new ValidationError('original_price', 'قیمت اصلی نامعتبر است.');
        }
        $stock = V::int($in, 'stock', 0, 1_000_000, 'موجودی');
        $category = V::optionalStr($in, 'category', 64);
        $description = V::optionalStr($in, 'description', 20000) ?? '';
        $article = V::optionalStr($in, 'article', 200000) ?? '';
        $status = in_array(($in['status'] ?? 'published'), ['published', 'draft'], true)
            ? (string) $in['status']
            : 'published';

        $images = self::normaliseMediaList($in['images'] ?? []);
        $videos = self::normaliseMediaList($in['videos'] ?? []);
        $image = V::optionalStr($in, 'image', 2048) ?? ($images[0] ?? '');

        $slugSource = V::optionalStr($in, 'slug', 200) ?? $title;
        $slug = self::uniqueSlug($slugSource, $existing['id'] ?? null);

        $record = [
            'title' => $title,
            'category' => $category,
            'price' => $price,
            'original_price' => $originalPrice,
            'stock' => $stock,
            'description' => $description,
            'image' => $image,
            'images' => json_encode($images, JSON_UNESCAPED_UNICODE),
            'article' => $article,
            'videos' => json_encode($videos, JSON_UNESCAPED_UNICODE),
            'slug' => $slug,
            'seo_title' => V::optionalStr($in, 'seo_title', 500),
            'seo_description' => V::optionalStr($in, 'seo_description', 500),
            'status' => $status,
            'updated_at' => Db::now(),
        ];

        if ($existing !== null) {
            Db::update('products', (string) $existing['id'], $record);
            Security::audit('product_updated', 'product', (string) $existing['id']);
            return ['id' => (string) $existing['id']];
        }

        $newId = $id !== '' && preg_match('/^[a-zA-Z0-9_-]{6,64}$/', $id) ? $id : Db::id();
        Db::insert('products', $record + [
            'id' => $newId,
            'rating' => 0,
            'sales' => 0,
            'created_at' => Db::now(),
        ]);
        Security::audit('product_created', 'product', $newId);
        return ['id' => $newId];
    }

    /** @param array<string,mixed> $in */
    public static function deleteProduct(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $id = V::str($in, 'id', 1, 64, 'شناسه');
        $deleted = Db::exec('DELETE FROM products WHERE id = :id', [':id' => $id]);
        Security::audit('product_deleted', 'product', $id);
        return ['deleted' => $deleted > 0];
    }

    /** @param array<string,mixed> $in */
    public static function saveCategory(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $title = V::str($in, 'title', 2, 255, 'عنوان دسته');
        $icon = V::optionalStr($in, 'icon', 50) ?? '';
        $id = trim((string) ($in['id'] ?? ''));
        $slug = self::uniqueSlug($title, null, 'categories');
        $sort = max(0, (int) ($in['sort_order'] ?? 0));

        if ($id !== '' && Db::val('SELECT id FROM categories WHERE id = :id', [':id' => $id]) !== null) {
            Db::update('categories', $id, ['title' => $title, 'icon' => $icon, 'sort_order' => $sort]);
            Security::audit('category_updated', 'category', $id);
            return ['id' => $id];
        }

        $newId = $id !== '' ? $id : Db::id();
        Db::insert('categories', ['id' => $newId, 'title' => $title, 'icon' => $icon, 'slug' => $slug, 'sort_order' => $sort]);
        Security::audit('category_created', 'category', $newId);
        return ['id' => $newId];
    }

    /** @param array<string,mixed> $in */
    public static function deleteCategory(array $in): array
    {
        Auth::requireAdmin(['superadmin', 'admin']);
        $id = V::str($in, 'id', 1, 64, 'شناسه');
        $inUse = (int) Db::val('SELECT COUNT(*) FROM products WHERE category = :id', [':id' => $id]);
        if ($inUse > 0) {
            json_error('این دسته در ' . $inUse . ' محصول استفاده شده و قابل حذف نیست.', 409, 'CATEGORY_IN_USE');
        }
        Db::exec('DELETE FROM categories WHERE id = :id', [':id' => $id]);
        Security::audit('category_deleted', 'category', $id);
        return ['deleted' => true];
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    /** @param array<string,mixed> $row @return array<string,mixed> */
    public static function publicProduct(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'title' => (string) $row['title'],
            'category' => (string) ($row['category'] ?? ''),
            'price' => (int) $row['price'],
            'original_price' => (int) ($row['original_price'] ?? 0),
            'stock' => (int) ($row['stock'] ?? 0),
            'image' => (string) ($row['image'] ?? ''),
            'slug' => (string) ($row['slug'] ?? ''),
            'rating' => (float) ($row['rating'] ?? 0),
            'sales' => (int) ($row['sales'] ?? 0),
            'created_at' => $row['created_at'] ?? null,
        ];
    }

    /** @return string[] */
    private static function decodeList($value): array
    {
        if (is_array($value)) {
            return array_values(array_filter($value, 'is_string'));
        }
        if (is_string($value) && $value !== '') {
            $decoded = json_decode($value, true);
            if (is_array($decoded)) {
                return array_values(array_filter($decoded, 'is_string'));
            }
        }
        return [];
    }

    /**
     * Accepts arrays or comma separated strings, keeps only http(s)/relative URLs
     * or data:image payloads, caps the list.
     *
     * @param mixed $value
     * @return string[]
     */
    private static function normaliseMediaList($value): array
    {
        $items = is_array($value) ? $value : (is_string($value) ? explode(',', $value) : []);
        $out = [];
        foreach ($items as $item) {
            if (!is_string($item)) {
                continue;
            }
            $item = trim($item);
            if ($item === '' || mb_strlen($item) > 2048) {
                continue;
            }
            if (preg_match('#^(https?://|/|\./|data:image/)#i', $item) !== 1) {
                continue;
            }
            if (preg_match('/^\s*javascript:/i', $item)) {
                continue;
            }
            $out[] = $item;
            if (count($out) >= 20) {
                break;
            }
        }
        return $out;
    }

    private static function uniqueSlug(string $source, ?string $ignoreId, string $table = 'products'): string
    {
        $base = self::slugify($source);
        if ($base === '') {
            $base = 'item-' . substr(bin2hex(random_bytes(4)), 0, 6);
        }
        $slug = $base;
        $i = 1;
        while (true) {
            $params = [':s' => $slug];
            $sql = "SELECT id FROM {$table} WHERE slug = :s";
            if ($ignoreId !== null) {
                $sql .= ' AND id <> :id';
                $params[':id'] = $ignoreId;
            }
            if (Db::val($sql . ' LIMIT 1', $params) === null) {
                return $slug;
            }
            $i++;
            $slug = $base . '-' . $i;
            if ($i > 50) {
                return $base . '-' . substr(bin2hex(random_bytes(4)), 0, 6);
            }
        }
    }

    public static function slugify(string $text): string
    {
        $text = trim(mb_strtolower($text));
        $text = preg_replace('/[\x{200C}\x{200F}\x{200E}]/u', '-', $text) ?? '';
        $text = preg_replace('/[^\p{L}\p{N}]+/u', '-', $text) ?? '';
        $text = trim($text, '-');
        return mb_substr($text, 0, 180);
    }
}

-- ═══════════════════════════════════════════════════════════════════════════
-- Arya Shop — schema v2 (MySQL 5.7+ / 8.0, InnoDB, utf8mb4)
-- Applied once by install.php. Safe to re-run (IF NOT EXISTS).
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `id` VARCHAR(64) NOT NULL,
  `applied_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Customers ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(26) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(190) NULL,
  `phone` VARCHAR(20) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `national_id` VARCHAR(10) NULL,
  `addresses` JSON NULL,
  `status` ENUM('active','blocked') NOT NULL DEFAULT 'active',
  `email_verified_at` DATETIME NULL,
  `phone_verified_at` DATETIME NULL,
  `password_changed_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Admins ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `admins` (
  `id` CHAR(26) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `phone` VARCHAR(20) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('superadmin','admin','support') NOT NULL DEFAULT 'admin',
  `two_factor_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `two_factor_password_hash` VARCHAR(255) NULL,
  `failed_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `locked_until` DATETIME NULL,
  `last_login_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admins_email` (`email`),
  UNIQUE KEY `uq_admins_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Catalogue ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `categories` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `slug` VARCHAR(190) NULL,
  `icon` VARCHAR(50) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(500) NOT NULL,
  `category` VARCHAR(64) NULL,
  `price` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `original_price` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `description` TEXT NULL,
  `image` TEXT NULL,
  `images` LONGTEXT NULL,
  `article` LONGTEXT NULL,
  `videos` LONGTEXT NULL,
  `slug` VARCHAR(190) NULL,
  `seo_title` VARCHAR(500) NULL,
  `seo_description` TEXT NULL,
  `rating` DECIMAL(3,1) NOT NULL DEFAULT 0,
  `sales` INT NOT NULL DEFAULT 0,
  `status` ENUM('published','draft') NOT NULL DEFAULT 'published',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_slug` (`slug`),
  KEY `idx_products_category` (`category`),
  KEY `idx_products_status_created` (`status`, `created_at`),
  KEY `idx_products_price` (`price`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Orders ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `orders` (
  `id` CHAR(26) NOT NULL,
  `user_id` CHAR(26) NULL,
  `user_name` VARCHAR(120) NOT NULL,
  `user_phone` VARCHAR(20) NOT NULL,
  `address` TEXT NOT NULL,
  `delivery_slot` VARCHAR(100) NULL,
  `subtotal` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `shipping` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `discount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `total` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `status` ENUM('pending','processing','shipped','delivered','canceled') NOT NULL DEFAULT 'pending',
  `payment_status` ENUM('unpaid','pending','paid','sandbox_paid','failed','refunded') NOT NULL DEFAULT 'unpaid',
  `payment_id` CHAR(26) NULL,
  `note` VARCHAR(500) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_orders_user` (`user_id`, `created_at`),
  KEY `idx_orders_status_created` (`status`, `created_at`),
  KEY `idx_orders_payment_status` (`payment_status`),
  CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_items` (
  `id` CHAR(26) NOT NULL,
  `order_id` CHAR(26) NOT NULL,
  `product_id` VARCHAR(64) NULL,
  `title` VARCHAR(500) NOT NULL,
  `unit_price` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `qty` INT NOT NULL DEFAULT 1,
  `line_total` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  KEY `idx_order_items_product` (`product_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id` CHAR(26) NOT NULL,
  `order_id` CHAR(26) NOT NULL,
  `gateway` VARCHAR(32) NOT NULL,
  `amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `authority` VARCHAR(190) NULL,
  `status` ENUM('pending','paid','sandbox_paid','failed','refunded') NOT NULL DEFAULT 'pending',
  `reference` VARCHAR(190) NULL,
  `raw` LONGTEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `verified_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payments_authority` (`authority`),
  KEY `idx_payments_order` (`order_id`),
  CONSTRAINT `fk_payments_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Support (used by the next phase; created now so the schema is complete) ──
CREATE TABLE IF NOT EXISTS `reviews` (
  `id` CHAR(26) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `user_id` CHAR(26) NULL,
  `user_name` VARCHAR(120) NOT NULL,
  `rating` TINYINT NOT NULL DEFAULT 0,
  `text` TEXT NOT NULL,
  `status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `likes` INT NOT NULL DEFAULT 0,
  `dislikes` INT NOT NULL DEFAULT 0,
  `parent` CHAR(26) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_reviews_product_status` (`product_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tickets` (
  `id` CHAR(26) NOT NULL,
  `user_id` CHAR(26) NULL,
  `user_phone` VARCHAR(20) NULL,
  `user_name` VARCHAR(120) NULL,
  `subject` VARCHAR(500) NOT NULL,
  `status` ENUM('open','answered','closed') NOT NULL DEFAULT 'open',
  `priority` ENUM('normal','urgent') NOT NULL DEFAULT 'normal',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tickets_status` (`status`, `created_at`),
  KEY `idx_tickets_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ticket_messages` (
  `id` CHAR(26) NOT NULL,
  `ticket_id` CHAR(26) NOT NULL,
  `author_type` ENUM('user','admin') NOT NULL,
  `author_id` CHAR(26) NULL,
  `body` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ticket_messages_ticket` (`ticket_id`, `created_at`),
  CONSTRAINT `fk_ticket_messages_ticket` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Security ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `otp_codes` (
  `id` CHAR(26) NOT NULL,
  `subject_type` VARCHAR(20) NOT NULL,
  `subject_id` CHAR(26) NOT NULL,
  `purpose` VARCHAR(32) NOT NULL,
  `code_hash` CHAR(64) NOT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_otp_lookup` (`subject_type`, `subject_id`, `purpose`, `consumed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` CHAR(26) NOT NULL,
  `user_id` CHAR(26) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_password_resets_token` (`token_hash`),
  KEY `idx_password_resets_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rate_limits` (
  `bucket` VARCHAR(190) NOT NULL,
  `hits` INT UNSIGNED NOT NULL DEFAULT 0,
  `window_start` DATETIME NOT NULL,
  PRIMARY KEY (`bucket`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id` CHAR(26) NOT NULL,
  `actor_type` ENUM('guest','user','admin') NOT NULL DEFAULT 'guest',
  `actor_id` VARCHAR(64) NULL,
  `action` VARCHAR(64) NOT NULL,
  `target_type` VARCHAR(32) NULL,
  `target_id` VARCHAR(64) NULL,
  `ip` VARCHAR(45) NULL,
  `meta` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_actor` (`actor_type`, `actor_id`, `created_at`),
  KEY `idx_audit_action` (`action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `schema_migrations` (`id`) VALUES ('001_init');

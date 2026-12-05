-- Arya Shop — coupons (FUN-08)
--
-- Applied by install.php after 001_init.sql, and re-runnable: `CREATE TABLE IF
-- NOT EXISTS` plus an `ALTER TABLE` whose duplicate-column error is tolerated.

CREATE TABLE IF NOT EXISTS `coupons` (
  `id` CHAR(26) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `type` ENUM('percent','fixed') NOT NULL DEFAULT 'percent',
  `value` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `min_subtotal` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `max_discount` DECIMAL(18,0) NULL,
  `max_uses` INT UNSIGNED NOT NULL DEFAULT 0,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `per_user_limit` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `starts_at` DATETIME NULL,
  `expires_at` DATETIME NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_coupons_code` (`code`),
  KEY `idx_coupons_active_expiry` (`active`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coupon_redemptions` (
  `id` CHAR(26) NOT NULL,
  `coupon_id` CHAR(26) NOT NULL,
  `user_id` CHAR(26) NULL,
  `order_id` CHAR(26) NOT NULL,
  `amount` DECIMAL(18,0) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_redemptions_order` (`order_id`),
  KEY `idx_redemptions_user` (`coupon_id`, `user_id`),
  CONSTRAINT `fk_redemptions_coupon` FOREIGN KEY (`coupon_id`) REFERENCES `coupons` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_redemptions_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MySQL 8 has no `ADD COLUMN IF NOT EXISTS`; install.php tolerates error 1060.
ALTER TABLE `orders` ADD COLUMN `coupon_code` VARCHAR(40) NULL AFTER `discount`;

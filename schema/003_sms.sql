-- Arya Shop — SMS panel (settings, budget, delivery log)
--
-- Applied by install.php together with the other schema files; re-runnable.

CREATE TABLE IF NOT EXISTS `sms_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `provider` ENUM('outbox','kavenegar','smsir','generic') NOT NULL DEFAULT 'outbox',
  `api_key_enc` TEXT NULL,
  `api_key_mode` ENUM('none','sodium','openssl','hmac1','plain') NOT NULL DEFAULT 'none',
  `sender` VARCHAR(40) NULL,
  `generic_url` VARCHAR(500) NULL,
  `price_per_sms` DECIMAL(12,0) NOT NULL DEFAULT 150,
  `monthly_budget` DECIMAL(14,0) NOT NULL DEFAULT 0,
  `chars_per_segment` SMALLINT UNSIGNED NOT NULL DEFAULT 70,
  `events` TEXT NULL,
  `updated_by` CHAR(26) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sms_log` (
  `id` CHAR(26) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `event` VARCHAR(40) NOT NULL,
  `provider` VARCHAR(20) NOT NULL DEFAULT 'outbox',
  `segments` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `cost` DECIMAL(12,0) NOT NULL DEFAULT 0,
  `status` ENUM('sent','failed','blocked','queued') NOT NULL DEFAULT 'queued',
  `response` VARCHAR(300) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sms_log_created` (`created_at`),
  KEY `idx_sms_log_status_created` (`status`, `created_at`),
  KEY `idx_sms_log_event` (`event`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

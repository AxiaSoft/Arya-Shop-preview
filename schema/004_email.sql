-- Arya Shop — e-mail panel (SMTP settings + delivery log)
--
-- Applied by install.php together with the other schema files; re-runnable.

CREATE TABLE IF NOT EXISTS `email_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `transport` ENUM('outbox','smtp','mail') NOT NULL DEFAULT 'outbox',
  `host` VARCHAR(190) NULL,
  `port` SMALLINT UNSIGNED NOT NULL DEFAULT 587,
  `encryption` ENUM('tls','ssl','none') NOT NULL DEFAULT 'tls',
  `username` VARCHAR(190) NULL,
  `password_enc` TEXT NULL,
  `password_mode` ENUM('none','sodium','openssl','hmac1','plain') NOT NULL DEFAULT 'none',
  `from_address` VARCHAR(190) NULL,
  `from_name` VARCHAR(80) NULL,
  `events` TEXT NULL,
  `updated_by` CHAR(26) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_log` (
  `id` CHAR(26) NOT NULL,
  `recipient` VARCHAR(190) NOT NULL,
  `event` VARCHAR(40) NOT NULL,
  `transport` VARCHAR(20) NOT NULL DEFAULT 'outbox',
  `status` ENUM('sent','failed','blocked','queued') NOT NULL DEFAULT 'queued',
  `response` VARCHAR(300) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_email_log_created` (`created_at`),
  KEY `idx_email_log_status_created` (`status`, `created_at`),
  KEY `idx_email_log_event` (`event`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

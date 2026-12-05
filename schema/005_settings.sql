-- Arya Shop — shop identity & contact settings
--
-- One row, edited from the admin panel ("تنظیمات فروشگاه"). The storefront
-- reads the public fields through `site.settings` so the footer, the contact
-- page and the legal pages stop carrying hard-coded placeholders.

CREATE TABLE IF NOT EXISTS `site_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `store_name` VARCHAR(120) NULL,
  `legal_name` VARCHAR(160) NULL,
  `national_id` CHAR(10) NULL,
  `email` VARCHAR(190) NULL,
  `phone` VARCHAR(40) NULL,
  `address` VARCHAR(400) NULL,
  `working_hours` VARCHAR(120) NULL,
  `return_window_days` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `instagram` VARCHAR(200) NULL,
  `telegram` VARCHAR(200) NULL,
  `whatsapp` VARCHAR(200) NULL,
  `enamad_url` VARCHAR(300) NULL,
  `samandehi_url` VARCHAR(300) NULL,
  `updated_by` CHAR(26) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

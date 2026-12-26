-- 0048 — multichannel foundations (Shopify pivot → TikTok, Amazon, eBay, Google). No behaviour change:
-- existing code keeps reading channel_content for locale 'en' and tiktok_shop_listings as before.

-- 1. Base content per locale: 5 key bullets + search keywords.
ALTER TABLE `product_translations` ADD COLUMN `bullets` TEXT;   -- JSON array of strings (max 5)
ALTER TABLE `product_translations` ADD COLUMN `keywords` TEXT;  -- comma-separated search terms

-- 2. channel_content gains a locale (PK product × platform × locale) + bullets/keywords. Exceptions only.
CREATE TABLE `channel_content_new` (
  `product_id`       TEXT NOT NULL REFERENCES `products`(`id`),
  `platform`         TEXT NOT NULL,
  `locale`           TEXT NOT NULL DEFAULT 'en',
  `title`            TEXT,
  `description`      TEXT,
  `meta_description` TEXT,
  `bullets`          TEXT,
  `keywords`         TEXT,
  `updated_at`       DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`product_id`, `platform`, `locale`)
);
INSERT INTO `channel_content_new` (`product_id`, `platform`, `locale`, `title`, `description`, `meta_description`, `updated_at`)
  SELECT `product_id`, `platform`, 'en', `title`, `description`, `meta_description`, `updated_at` FROM `channel_content`;
DROP TABLE `channel_content`;
ALTER TABLE `channel_content_new` RENAME TO `channel_content`;

-- 3. Category / attribute mapping for the new marketplaces.
ALTER TABLE `channel_category_map` ADD COLUMN `ebay_category_id` TEXT;
ALTER TABLE `channel_category_map` ADD COLUMN `amazon_product_type` TEXT;
ALTER TABLE `channel_category_map` ADD COLUMN `google_category` TEXT;      -- Google product taxonomy id or path
ALTER TABLE `channel_category_map` ADD COLUMN `attribute_map` TEXT;        -- JSON {wizhardKey: platformAttributeName}

-- 4. One listing/price table for every channel (product × channel × region). Prices are set by Hadrien.
CREATE TABLE IF NOT EXISTS `channel_listings` (
  `product_id`    TEXT NOT NULL REFERENCES `products`(`id`),
  `channel`       TEXT NOT NULL,              -- 'tiktok' | 'amazon' | 'ebay' | 'shopify'
  `region`        TEXT NOT NULL,              -- 'IE' | 'FR' | 'ES' | ...
  `price`         REAL,                       -- price WE want, EUR incl. VAT; NULL = never pushed
  `for_sale`      INTEGER NOT NULL DEFAULT 0,
  `external_id`   TEXT,                       -- TikTok product id / ASIN / eBay item id
  `external_sku`  TEXT,                       -- TikTok sku id / Amazon seller SKU / eBay offer id
  `live_price`    REAL,
  `currency`      TEXT,
  `live_status`   TEXT,
  `audit_status`  TEXT,
  `last_seen_at`  TEXT,
  `pushed_at`     TEXT,
  `updated_at`    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`product_id`, `channel`, `region`)
);
CREATE INDEX IF NOT EXISTS `idx_channel_listings_channel` ON `channel_listings` (`channel`, `region`);
INSERT OR IGNORE INTO `channel_listings`
  (`product_id`, `channel`, `region`, `price`, `for_sale`, `external_id`, `external_sku`, `live_price`, `currency`,
   `live_status`, `audit_status`, `last_seen_at`, `pushed_at`, `updated_at`)
  SELECT `product_id`, 'tiktok', `region`, `price`, `for_sale`, `tiktok_product_id`, `tiktok_sku_id`, `live_price`,
         `currency`, `live_status`, `audit_status`, `last_seen_at`, `price_pushed_at`, `updated_at`
  FROM `tiktok_shop_listings`;

-- 5. Readiness rules for the Irish marketplaces (read by readiness checks only; nothing is pushed yet).
INSERT OR IGNORE INTO `channel_field_rules` (`platform`, `field_key`, `pushed`, `required`, `notes`) VALUES
  ('amazon_ie', 'ean',      1, 1, 'matches the existing Acer ASIN'),
  ('amazon_ie', 'price',    1, 1, 'channel_listings amazon/IE, set by Hadrien'),
  ('amazon_ie', 'title',    0, 0, 'catalogue content belongs to the ASIN'),
  ('ebay_ie',   'title',    1, 1, 'max 80 characters'),
  ('ebay_ie',   'description', 1, 1, 'simple HTML, no active content'),
  ('ebay_ie',   'ean',      1, 1, NULL),
  ('ebay_ie',   'vendor',   1, 1, 'brand item specific'),
  ('ebay_ie',   'attributes', 1, 1, 'item specifics via attribute_map'),
  ('ebay_ie',   'category', 1, 1, 'channel_category_map.ebay_category_id'),
  ('ebay_ie',   'images',   1, 1, 'photo 1 white background, no text'),
  ('ebay_ie',   'price',    1, 1, 'channel_listings ebay/IE, set by Hadrien'),
  ('google_ie', 'title',    1, 1, 'max 150 characters'),
  ('google_ie', 'description', 1, 1, 'plain text, max 5000'),
  ('google_ie', 'ean',      1, 1, 'GTIN'),
  ('google_ie', 'vendor',   1, 1, 'brand'),
  ('google_ie', 'category', 1, 0, 'channel_category_map.google_category'),
  ('google_ie', 'images',   1, 1, 'no promotional overlay'),
  ('google_ie', 'price',    1, 1, 'Shopify price (komputerzz.com)');

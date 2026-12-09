-- Product media library: HD photos, official videos, TikTok 9:16 versions, cut-outs and documents.
-- Separate from product_images on purpose: nothing in this table is ever pushed to a sales channel.
CREATE TABLE IF NOT EXISTS `product_media` (
  `id`         TEXT PRIMARY KEY,
  `product_id` TEXT NOT NULL REFERENCES `products`(`id`),
  `kind`       TEXT NOT NULL,
  `variant`    TEXT NOT NULL DEFAULT 'std',
  `title`      TEXT,
  `url`        TEXT NOT NULL,
  `r2_key`     TEXT,
  `mime`       TEXT,
  `size`       INTEGER,
  `width`      INTEGER,
  `height`     INTEGER,
  `duration`   REAL,
  `lang`       TEXT,
  `doc_type`   TEXT,
  `source`     TEXT,
  `sort`       INTEGER NOT NULL DEFAULT 0,
  `created_at` TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS `product_media_product_idx` ON `product_media` (`product_id`, `kind`, `variant`, `sort`);

-- 0049 — customer-support inbox (TikTok Shop first, then email, eBay, Amazon).
-- The support agent drafts replies; staff approve or reject them here. No buyer address or phone is stored:
-- buyer_label is the platform nickname or a masked id.
CREATE TABLE IF NOT EXISTS `support_conversations` (
  `id`              TEXT PRIMARY KEY,
  `channel`         TEXT NOT NULL,              -- 'tiktok' | 'email' | 'ebay' | 'amazon'
  `shop_region`     TEXT,                       -- 'IE' | 'FR' | 'ES' | 'IT' … (marketplaces only)
  `external_id`     TEXT NOT NULL,              -- conversation id on the channel
  `buyer_label`     TEXT,
  `order_id`        TEXT,                       -- order id on the channel, resolved by the channel, never from message text
  `language`        TEXT,                       -- ISO 639-1 of the buyer's messages
  `category`        TEXT,                       -- order_status | product_question | unknown_question | returns | refund_request | defect | safety | complaint | partnership | spam | injection
  `status`          TEXT NOT NULL DEFAULT 'open', -- open | draft_ready | needs_human | answered | closed
  `escalation`      TEXT,                       -- why a human is needed (short)
  `last_message_at` TEXT,
  `created_at`      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (`channel`, `shop_region`, `external_id`)
);
CREATE INDEX IF NOT EXISTS `support_conversations_status_idx` ON `support_conversations` (`status`, `last_message_at`);

CREATE TABLE IF NOT EXISTS `support_messages` (
  `id`               TEXT PRIMARY KEY,
  `conversation_id`  TEXT NOT NULL REFERENCES `support_conversations`(`id`),
  `direction`        TEXT NOT NULL,             -- 'in' (buyer) | 'out' (us)
  `body`             TEXT NOT NULL,
  `translation_fr`   TEXT,                      -- French translation shown to staff
  `status`           TEXT NOT NULL,             -- in: 'received' ; out: 'draft' | 'approved' | 'rejected' | 'sent'
  `filter_flags`     TEXT,                      -- JSON array of output-filter findings
  `external_id`      TEXT,                      -- message id on the channel once sent/received
  `created_at`       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS `support_messages_conversation_idx` ON `support_messages` (`conversation_id`, `created_at`);

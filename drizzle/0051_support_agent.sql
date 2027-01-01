-- 0051 — support agent runtime: which inbound messages the agent has handled, which finished conversations were
-- reported to Hadrien (Telegram transcript after 30 min of silence), and the platform sender/type of each message.
ALTER TABLE `support_messages` ADD COLUMN `handled_at` TEXT;       -- inbound: when the agent processed it
ALTER TABLE `support_messages` ADD COLUMN `sender_role` TEXT;      -- BUYER | SHOP | CUSTOMER_SERVICE | AGENT | SYSTEM …
ALTER TABLE `support_messages` ADD COLUMN `message_type` TEXT;     -- TEXT | IMAGE | ORDER_CARD | PRODUCT_CARD …
ALTER TABLE `support_messages` ADD COLUMN `sent_at` TEXT;
ALTER TABLE `support_conversations` ADD COLUMN `reported_at` TEXT; -- last Telegram transcript of this conversation
ALTER TABLE `support_conversations` ADD COLUMN `alert` TEXT;       -- safety | legal | partner (immediate alert sent)
CREATE UNIQUE INDEX IF NOT EXISTS `support_messages_external_idx` ON `support_messages` (`conversation_id`, `external_id`);
CREATE INDEX IF NOT EXISTS `support_messages_pending_idx` ON `support_messages` (`direction`, `handled_at`);

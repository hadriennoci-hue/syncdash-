-- 0050 — support-agent knowledge base (layers 2–5; layer 1 = products, read from the catalogue).
-- Written only by staff/Claude (admin token) after Hadrien approves a change; the agent reads it (read-only token).
-- Every change keeps the previous text in support_knowledge_history.
CREATE TABLE IF NOT EXISTS `support_knowledge` (
  `id`          TEXT PRIMARY KEY,               -- '<slug>:<language>'
  `slug`        TEXT NOT NULL,                  -- e.g. 'returns-website', 'scenario-affiliate-program'
  `language`    TEXT NOT NULL DEFAULT 'en',     -- ISO 639-1; 'en' is the reference text, others are translations
  `layer`       TEXT NOT NULL,                  -- policy | scenario | faq | rule | link
  `channel`     TEXT NOT NULL DEFAULT 'all',    -- all | tiktok | amazon | ebay | website | email
  `title`       TEXT NOT NULL,
  `body`        TEXT NOT NULL,                  -- policy: quoted verbatim; scenario: when → reply → escalate; link: the URL
  `source`      TEXT,                           -- where the text comes from (page, decision date)
  `status`      TEXT NOT NULL DEFAULT 'active', -- active | archived
  `version`     INTEGER NOT NULL DEFAULT 1,
  `updated_by`  TEXT,
  `created_at`  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (`slug`, `language`)
);
CREATE INDEX IF NOT EXISTS `support_knowledge_layer_idx` ON `support_knowledge` (`layer`, `channel`, `status`);

CREATE TABLE IF NOT EXISTS `support_knowledge_history` (
  `id`            TEXT PRIMARY KEY,
  `knowledge_id`  TEXT NOT NULL REFERENCES `support_knowledge`(`id`),
  `version`       INTEGER NOT NULL,             -- version this row describes
  `title`         TEXT NOT NULL,
  `body`          TEXT NOT NULL,
  `status`        TEXT NOT NULL,
  `note`          TEXT,                         -- why it changed
  `changed_by`    TEXT,
  `changed_at`    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS `support_knowledge_history_idx` ON `support_knowledge_history` (`knowledge_id`, `version`);

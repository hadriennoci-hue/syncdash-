/**
 * Support-agent knowledge base (layers 2–5: official texts, scenarios, FAQ, rules, allowed links).
 *
 * Layer 1 (products) is the catalogue itself. Entries are written only with the admin token — by Claude, after
 * Hadrien approves the change — and read by the support agent with the read-only token. Every change bumps the
 * version and keeps the previous text in support_knowledge_history; nothing is ever deleted (archive instead).
 */
import { and, asc, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import { supportKnowledge, supportKnowledgeHistory } from '@/lib/db/schema'

export const KNOWLEDGE_LAYERS = ['policy', 'scenario', 'faq', 'rule', 'link'] as const
export const KNOWLEDGE_CHANNELS = ['all', 'tiktok', 'amazon', 'ebay', 'website', 'email'] as const
export type KnowledgeLayer = (typeof KNOWLEDGE_LAYERS)[number]
export type KnowledgeChannel = (typeof KNOWLEDGE_CHANNELS)[number]

export interface KnowledgeInput {
  layer: KnowledgeLayer
  channel: KnowledgeChannel
  title: string
  body: string
  source?: string | null
  status?: 'active' | 'archived'
  note?: string | null
  updatedBy?: string | null
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const LANG_RE = /^[a-z]{2}$/

export function knowledgeId(slug: string, language: string): string {
  return `${slug}:${language}`
}

/** True when the new input changes something the agent sees (no version bump for a no-op save). */
export function isMeaningfulChange(
  current: { layer: string; channel: string; title: string; body: string; source: string | null; status: string },
  next: KnowledgeInput,
): boolean {
  return current.layer !== next.layer
    || current.channel !== next.channel
    || current.title !== next.title
    || current.body !== next.body
    || (current.source ?? null) !== (next.source ?? null)
    || current.status !== (next.status ?? 'active')
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function listKnowledge(filter: {
  layer?: KnowledgeLayer
  channel?: KnowledgeChannel
  language?: string
  includeArchived?: boolean
} = {}) {
  const conds = [
    filter.layer ? eq(supportKnowledge.layer, filter.layer) : undefined,
    filter.channel ? eq(supportKnowledge.channel, filter.channel) : undefined,
    filter.language ? eq(supportKnowledge.language, filter.language) : undefined,
    filter.includeArchived ? undefined : eq(supportKnowledge.status, 'active'),
  ].filter((c) => c !== undefined)
  return db.select().from(supportKnowledge)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(supportKnowledge.layer), asc(supportKnowledge.slug), asc(supportKnowledge.language))
}

export async function getKnowledge(slug: string, language = 'en') {
  const entry = await db.query.supportKnowledge.findFirst({ where: eq(supportKnowledge.id, knowledgeId(slug, language)) })
  if (!entry) return null
  const history = await db.select().from(supportKnowledgeHistory)
    .where(eq(supportKnowledgeHistory.knowledgeId, entry.id))
    .orderBy(desc(supportKnowledgeHistory.version))
  return { entry, history }
}

/** Create or update one entry; the previous version goes to the history. Returns the stored version. */
export async function upsertKnowledge(slug: string, language: string, input: KnowledgeInput) {
  const id = knowledgeId(slug, language)
  const now = new Date().toISOString()
  const current = await db.query.supportKnowledge.findFirst({ where: eq(supportKnowledge.id, id) })
  const status = input.status ?? 'active'

  if (!current) {
    await db.insert(supportKnowledge).values({
      id, slug, language, layer: input.layer, channel: input.channel, title: input.title, body: input.body,
      source: input.source ?? null, status, version: 1, updatedBy: input.updatedBy ?? null, createdAt: now, updatedAt: now,
    })
    await db.insert(supportKnowledgeHistory).values({
      id: `${id}:v1`, knowledgeId: id, version: 1, title: input.title, body: input.body, status,
      note: input.note ?? 'created', changedBy: input.updatedBy ?? null, changedAt: now,
    })
    return { id, version: 1, changed: true }
  }

  if (!isMeaningfulChange(current, input)) return { id, version: current.version, changed: false }

  const version = current.version + 1
  // Optimistic lock on the version: a concurrent writer makes this update match no row.
  const res = await db.update(supportKnowledge).set({
    layer: input.layer, channel: input.channel, title: input.title, body: input.body, source: input.source ?? null,
    status, version, updatedBy: input.updatedBy ?? null, updatedAt: now,
  }).where(and(eq(supportKnowledge.id, id), eq(supportKnowledge.version, current.version))).returning({ id: supportKnowledge.id })
  if (!res.length) throw new Error(`${id} was changed meanwhile; reload and retry`)
  await db.insert(supportKnowledgeHistory).values({
    id: `${id}:v${version}`, knowledgeId: id, version, title: input.title, body: input.body, status,
    note: input.note ?? null, changedBy: input.updatedBy ?? null, changedAt: now,
  })
  return { id, version, changed: true }
}

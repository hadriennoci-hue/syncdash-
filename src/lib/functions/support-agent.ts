/**
 * What the support agent (VPS, support token) may read and write. Every write is limited to the support tables and
 * to the fields below; the agent can never approve its own draft or send an unapproved message.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, or } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import { products, supportConversations, supportMessages, tiktokShopListings } from '@/lib/db/schema'
import { tiktokApiCall } from '@/lib/functions/tiktok-api'
import { generateId } from '@/lib/utils/id'

export const ALERTS = ['safety', 'legal', 'partner'] as const

export interface AgentDecision {
  messageId: string
  category: string
  language: string
  translationFr?: string | null
  escalation?: string | null          // why a human must answer; null = the draft can be approved as is
  alert?: (typeof ALERTS)[number] | null
  draft?: { body: string; filterFlags?: string[]; translationFr?: string | null } | null
}

/** Conversation status after a decision (pure, unit-tested). */
export function statusAfterDecision(d: Pick<AgentDecision, 'escalation' | 'draft'>): 'needs_human' | 'draft_ready' {
  return d.escalation || !d.draft ? 'needs_human' : 'draft_ready'
}

/** Buyer messages the agent has not handled yet, with the conversation and its last 12 messages. */
export async function listPending(limit = 20) {
  const pending = await db.select().from(supportMessages)
    .where(and(eq(supportMessages.direction, 'in'), isNull(supportMessages.handledAt)))
    .orderBy(asc(supportMessages.createdAt)).limit(limit)
  const convIds = Array.from(new Set(pending.map((m) => m.conversationId)))
  if (!convIds.length) return []
  const convs = await db.select().from(supportConversations).where(inArray(supportConversations.id, convIds))
  const out = []
  for (const c of convs) {
    const history = await db.select().from(supportMessages).where(eq(supportMessages.conversationId, c.id))
      .orderBy(desc(supportMessages.createdAt)).limit(12)
    out.push({
      conversation: { id: c.id, channel: c.channel, shopRegion: c.shopRegion, orderId: c.orderId, buyerLabel: c.buyerLabel, status: c.status },
      pending: pending.filter((m) => m.conversationId === c.id).map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt })),
      history: history.reverse().map((m) => ({ id: m.id, direction: m.direction, body: m.body, status: m.status, createdAt: m.createdAt })),
    })
  }
  return out
}

export async function recordDecision(d: AgentDecision) {
  const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, d.messageId) })
  if (!msg || msg.direction !== 'in') throw new Error(`Inbound message ${d.messageId} not found`)
  const now = new Date().toISOString()
  // Handle each buyer message once.
  const claimed = await db.update(supportMessages)
    .set({ handledAt: now, translationFr: d.translationFr ?? null, updatedAt: now })
    .where(and(eq(supportMessages.id, d.messageId), isNull(supportMessages.handledAt))).returning({ id: supportMessages.id })
  if (!claimed.length) throw new Error('Message already handled')
  // Older unsent drafts of this conversation are superseded by the new one.
  await db.update(supportMessages).set({ status: 'rejected', updatedAt: now })
    .where(and(eq(supportMessages.conversationId, msg.conversationId), eq(supportMessages.direction, 'out'),
      eq(supportMessages.status, 'draft')))
  let draftId: string | null = null
  if (d.draft?.body) {
    draftId = generateId()
    await db.insert(supportMessages).values({
      id: draftId, conversationId: msg.conversationId, direction: 'out', body: d.draft.body.slice(0, 2000),
      status: 'draft', filterFlags: JSON.stringify(d.draft.filterFlags ?? []), senderRole: 'AGENT', messageType: 'TEXT',
      translationFr: d.draft.translationFr ?? null,
      createdAt: now, updatedAt: now,
    })
  }
  await db.update(supportConversations).set({
    category: d.category, language: d.language, escalation: d.escalation ?? null,
    ...(d.alert ? { alert: d.alert } : {}), status: statusAfterDecision(d), updatedAt: now,
  }).where(eq(supportConversations.id, msg.conversationId))
  return { messageId: d.messageId, draftId, status: statusAfterDecision(d) }
}

/** Conversations silent for `idleMinutes` whose latest state was not reported yet, with all their messages. */
export async function listFinished(idleMinutes = 30, limit = 20) {
  const cutoff = new Date(Date.now() - idleMinutes * 60_000).toISOString()
  const convs = await db.select().from(supportConversations)
    .where(and(lt(supportConversations.lastMessageAt, cutoff),
      or(isNull(supportConversations.reportedAt), lt(supportConversations.reportedAt, supportConversations.lastMessageAt))))
    .orderBy(asc(supportConversations.lastMessageAt)).limit(limit)
  const out = []
  for (const c of convs) {
    const messages = await db.select().from(supportMessages).where(eq(supportMessages.conversationId, c.id))
      .orderBy(asc(supportMessages.createdAt))
    out.push({ conversation: c, messages })
  }
  return out
}

export async function markReported(ids: string[]) {
  if (!ids.length) return { updated: 0 }
  const now = new Date().toISOString()
  await db.update(supportConversations).set({ reportedAt: now }).where(inArray(supportConversations.id, ids))
  return { updated: ids.length }
}

/** Channels whose replies the agent sends itself over SMTP (Amazon: to the buyer's relay address, from an approved sender). */
export const SMTP_CHANNELS = ['email', 'amazon']

/** Email replies are sent by the agent over SMTP: it reports the send here, only for an approved email reply. */
export async function markSentExternally(messageId: string, externalId: string | null) {
  const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, messageId) })
  if (!msg || msg.direction !== 'out' || msg.status !== 'approved') throw new Error('Only approved replies can be marked sent')
  const conv = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, msg.conversationId) })
  if (!conv || !SMTP_CHANNELS.includes(conv.channel)) throw new Error('Only email and Amazon replies are sent outside Wizhard')
  const now = new Date().toISOString()
  await db.update(supportMessages).set({ status: 'sent', externalId, sentAt: now, updatedAt: now })
    .where(and(eq(supportMessages.id, messageId), eq(supportMessages.status, 'approved')))
  await db.update(supportConversations).set({ status: 'answered', lastMessageAt: now, updatedAt: now })
    .where(eq(supportConversations.id, conv.id))
  return { id: messageId, status: 'sent' }
}

/** Approved replies waiting to be sent, with what the sender needs (email: recipient, subject and thread ids). */
export async function listApproved(limit = 20) {
  const rows = await db.select({
    id: supportMessages.id, body: supportMessages.body, conversationId: supportMessages.conversationId,
    channel: supportConversations.channel, externalId: supportConversations.externalId, shopRegion: supportConversations.shopRegion,
    buyerLabel: supportConversations.buyerLabel,
  }).from(supportMessages)
    .innerJoin(supportConversations, eq(supportConversations.id, supportMessages.conversationId))
    .where(and(eq(supportMessages.direction, 'out'), eq(supportMessages.status, 'approved')))
    .orderBy(asc(supportMessages.updatedAt)).limit(limit)
  const out = []
  for (const r of rows) {
    if (!SMTP_CHANNELS.includes(r.channel)) { out.push(r); continue }
    const inbound = await db.select({ body: supportMessages.body, externalId: supportMessages.externalId })
      .from(supportMessages)
      .where(and(eq(supportMessages.conversationId, r.conversationId), eq(supportMessages.direction, 'in')))
      .orderBy(asc(supportMessages.createdAt))
    const ids = inbound.map((m) => m.externalId).filter((x): x is string => !!x)
    out.push({ ...r, email: { to: r.buyerLabel, subject: emailSubject(inbound[0]?.body ?? ''), inReplyTo: ids[ids.length - 1] ?? null, references: ids } })
  }
  return out
}

/** "Re: <first subject>" from a stored inbound body that starts with "Subject: …" (pure, unit-tested). */
export function emailSubject(body: string): string {
  const m = /^Subject: (.*)$/m.exec(body)
  const subj = (m?.[1] ?? '').trim()
  if (!subj) return 'Re: your message to Tech Store by ACER'
  return /^(re|aw|rv|r)\s*:/i.test(subj) ? subj : `Re: ${subj}`
}

/** Activity since `since` for the daily digest: conversations touched, with their latest state and buyer messages. */
export async function digestSince(since: string) {
  const convs = await db.select().from(supportConversations)
    .where(gte(supportConversations.updatedAt, since))
    .orderBy(asc(supportConversations.updatedAt)).limit(300)
  const out = []
  for (const c of convs) {
    const msgs = await db.select({
      direction: supportMessages.direction, body: supportMessages.body, status: supportMessages.status,
      translationFr: supportMessages.translationFr, createdAt: supportMessages.createdAt,
    }).from(supportMessages).where(eq(supportMessages.conversationId, c.id)).orderBy(asc(supportMessages.createdAt))
    out.push({ conversation: c, messages: msgs })
  }
  return out
}

/** The products we sell on TikTok Shop (catalogue fields only: what the agent may say about a product). */
export async function listSupportProducts() {
  const skus = await db.selectDistinct({ id: tiktokShopListings.productId }).from(tiktokShopListings)
  if (!skus.length) return []
  return db.select({
    sku: products.id, title: products.title, description: products.description, ean: products.ean,
    boxContents: products.boxContents, weight: products.weight, weightUnit: products.weightUnit,
    packageLengthMm: products.packageLengthMm, packageWidthMm: products.packageWidthMm,
    packageHeightMm: products.packageHeightMm, warrantyMonths: products.warrantyMonths,
  }).from(products).where(inArray(products.id, skus.map((s) => s.id)))
}

/** Pick only delivery facts from a TikTok order: no address, no phone, no payment data (pure, unit-tested). */
export function orderFacts(o: Record<string, unknown>) {
  const items = Array.isArray(o.line_items) ? (o.line_items as Record<string, unknown>[]) : []
  const first = items[0] ?? {}
  const t = (v: unknown) => (typeof v === 'number' && v > 0 ? new Date((v > 1e12 ? v : v * 1000)).toISOString().slice(0, 10) : null)
  return {
    id: String(o.id ?? ''),
    status: String(o.status ?? ''),
    created: t(o.create_time),
    paid: t(o.paid_time),
    shipped: t(o.rts_time ?? o.collection_time),
    delivered: t(o.delivery_time),
    carrier: (o.shipping_provider ?? first.shipping_provider_name ?? null) as string | null,
    trackingNumber: (o.tracking_number ?? first.tracking_number ?? null) as string | null,
    items: items.map((i) => String(i.product_name ?? '')).filter(Boolean),
  }
}

/** Delivery facts of the order TikTok linked to this conversation (never an order typed by the buyer). */
export async function conversationOrder(conversationId: string) {
  const c = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, conversationId) })
  if (!c || !c.orderId) return null
  if (c.channel !== 'tiktok' || !c.shopRegion) return null
  const res = (await tiktokApiCall('/order/202309/orders', {
    query: { ids: c.orderId }, useShopCipher: true, shopRegion: c.shopRegion,
  })) as { orders?: Record<string, unknown>[] }
  const o = res.orders?.[0]
  return o ? orderFacts(o) : null
}

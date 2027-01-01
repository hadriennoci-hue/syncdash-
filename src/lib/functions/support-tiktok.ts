/**
 * TikTok Shop customer-service conversations ⇄ support tables.
 *
 * syncTiktokConversations(): pulls the latest conversations of each authorised shop and their recent messages, and
 * upserts them (idempotent: messages are keyed by their TikTok id). The order linked to a conversation comes only
 * from ORDER_CARD messages sent by the platform, never from text typed by the buyer.
 * sendApprovedTiktokMessage(): sends ONE message that staff approved (status 'approved'); nothing else can be sent.
 */
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import { supportConversations, supportMessages } from '@/lib/db/schema'
import { tiktokApiCall } from '@/lib/functions/tiktok-api'
import { generateId } from '@/lib/utils/id'

export const TIKTOK_SUPPORT_REGIONS = ['IE', 'FR', 'ES', 'IT'] as const

interface TtSender { role?: string; nickname?: string; im_user_id?: string }
interface TtMessage { id?: string; type?: string; content?: string; create_time?: number; is_visible?: boolean; sender?: TtSender }
interface TtConversation {
  id?: string
  participants?: TtSender[]
  latest_message?: TtMessage
  create_time?: number
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

export function conversationKey(region: string, tiktokId: string): string {
  return `tiktok-${region.toLowerCase()}-${tiktokId}`
}

/** Seconds (TikTok) → ISO string; tolerates milliseconds. */
export function ttTime(t: number | undefined): string {
  if (!t) return new Date().toISOString()
  return new Date(t > 1e12 ? t : t * 1000).toISOString()
}

/** Readable body + platform-provided order id of a TikTok message. */
export function parseTtMessage(m: TtMessage): { body: string; orderId: string | null } {
  let c: Record<string, unknown> = {}
  try {
    c = m.content ? JSON.parse(m.content) : {}
  } catch {
    c = { content: m.content }
  }
  const type = (m.type ?? 'OTHER').toUpperCase()
  if (type === 'TEXT') return { body: String(c.content ?? '').trim(), orderId: null }
  if (type === 'ORDER_CARD') {
    const id = c.order_id ?? c.orderId
    return { body: `[order card ${id ?? ''}]`.trim(), orderId: id ? String(id) : null }
  }
  if (type === 'PRODUCT_CARD') return { body: `[product card ${c.product_id ?? ''}]`.trim(), orderId: null }
  if (type === 'IMAGE') return { body: '[image]', orderId: null }
  if (type === 'VIDEO') return { body: '[video]', orderId: null }
  return { body: `[${type.toLowerCase()}]`, orderId: null }
}

/** in = buyer; out = shop or TikTok customer service; system/robot messages are not stored. */
export function directionOf(role: string | undefined): 'in' | 'out' | null {
  const r = (role ?? '').toUpperCase()
  if (r === 'BUYER') return 'in'
  if (r === 'SHOP' || r === 'CUSTOMER_SERVICE') return 'out'
  return null
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

async function call<T>(path: string, region: string, opts: { method?: 'GET' | 'POST'; query?: Record<string, string>; body?: unknown } = {}) {
  return (await tiktokApiCall(path, { ...opts, useShopCipher: true, shopRegion: region })) as T
}

export async function syncTiktokConversations(regions: readonly string[] = TIKTOK_SUPPORT_REGIONS) {
  const summary: Record<string, { conversations: number; newMessages: number; error?: string }> = {}
  for (const region of regions) {
    const s = { conversations: 0, newMessages: 0 } as { conversations: number; newMessages: number; error?: string }
    summary[region] = s
    try {
      const list = await call<{ conversations?: TtConversation[] }>('/customer_service/202309/conversations', region,
        { query: { page_size: '20' } })
      for (const conv of list.conversations ?? []) {
        if (!conv.id) continue
        const id = conversationKey(region, conv.id)
        const existing = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, id) })
        const latestAt = ttTime(conv.latest_message?.create_time)
        if (existing?.lastMessageAt && existing.lastMessageAt >= latestAt) continue
        s.conversations++
        const buyer = conv.participants?.find((p) => (p.role ?? '').toUpperCase() === 'BUYER')
        const now = new Date().toISOString()
        if (!existing) {
          await db.insert(supportConversations).values({
            id, channel: 'tiktok', shopRegion: region, externalId: conv.id, buyerLabel: buyer?.nickname ?? null,
            status: 'open', lastMessageAt: latestAt, createdAt: ttTime(conv.create_time), updatedAt: now,
          })
        }
        const msgs = await call<{ messages?: TtMessage[] }>(
          `/customer_service/202309/conversations/${conv.id}/messages`, region, { query: { page_size: '20' } })
        let orderId: string | null = existing?.orderId ?? null
        let lastIn: string | null = null
        for (const m of (msgs.messages ?? []).slice().sort((a, b) => (a.create_time ?? 0) - (b.create_time ?? 0))) {
          const dir = directionOf(m.sender?.role)
          const parsed = parseTtMessage(m)
          if (parsed.orderId) orderId = parsed.orderId   // ORDER_CARD is generated by TikTok from the buyer's own order
          if (!dir || !m.id || m.is_visible === false) continue
          const dup = await db.query.supportMessages.findFirst({
            where: and(eq(supportMessages.conversationId, id), eq(supportMessages.externalId, m.id)),
          })
          if (dup) continue
          const at = ttTime(m.create_time)
          await db.insert(supportMessages).values({
            id: generateId(), conversationId: id, direction: dir, body: parsed.body || '[empty]',
            status: dir === 'in' ? 'received' : 'sent', externalId: m.id, senderRole: m.sender?.role ?? null,
            messageType: m.type ?? null, sentAt: dir === 'out' ? at : null,
            // Shop replies written outside the agent need no handling; only buyer messages wait for the agent.
            handledAt: dir === 'out' ? at : null, createdAt: at, updatedAt: now,
          })
          s.newMessages++
          if (dir === 'in') lastIn = at
        }
        await db.update(supportConversations).set({
          lastMessageAt: latestAt, orderId, buyerLabel: buyer?.nickname ?? existing?.buyerLabel ?? null,
          ...(lastIn && existing && ['answered', 'closed'].includes(existing.status) ? { status: 'open' } : {}),
          updatedAt: now,
        }).where(eq(supportConversations.id, id))
      }
    } catch (err) {
      s.error = err instanceof Error ? err.message.slice(0, 300) : 'unknown error'
    }
  }
  return summary
}

// ---------------------------------------------------------------------------
// Send (approved drafts only)
// ---------------------------------------------------------------------------

export async function sendApprovedTiktokMessage(messageId: string) {
  const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, messageId) })
  if (!msg) throw new Error(`Message ${messageId} not found`)
  if (msg.direction !== 'out' || msg.status !== 'approved') throw new Error(`Only approved replies can be sent (status: ${msg.status})`)
  const conv = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, msg.conversationId) })
  if (!conv || conv.channel !== 'tiktok' || !conv.shopRegion) throw new Error('Not a TikTok conversation')
  // Claim the message first so two senders cannot both send it.
  const now = new Date().toISOString()
  const claimed = await db.update(supportMessages).set({ status: 'sending', updatedAt: now })
    .where(and(eq(supportMessages.id, messageId), eq(supportMessages.status, 'approved'))).returning({ id: supportMessages.id })
  if (!claimed.length) throw new Error('Message was changed meanwhile')
  try {
    const res = await call<{ message_id?: string }>(`/customer_service/202309/conversations/${conv.externalId}/messages`,
      conv.shopRegion, { method: 'POST', body: { type: 'TEXT', content: JSON.stringify({ content: msg.body }) } })
    await db.update(supportMessages).set({
      status: 'sent', externalId: res.message_id ?? null, senderRole: 'AGENT', messageType: 'TEXT', sentAt: now, updatedAt: now,
    }).where(eq(supportMessages.id, messageId))
    await db.update(supportConversations).set({ status: 'answered', lastMessageAt: now, updatedAt: now })
      .where(eq(supportConversations.id, conv.id))
    return { id: messageId, status: 'sent', externalId: res.message_id ?? null }
  } catch (err) {
    await db.update(supportMessages).set({ status: 'approved', updatedAt: new Date().toISOString() })
      .where(eq(supportMessages.id, messageId))
    throw err
  }
}

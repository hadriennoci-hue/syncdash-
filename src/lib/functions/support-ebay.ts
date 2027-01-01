/**
 * eBay buyer messages (seller komputerzz, eBay.ie) ⇄ support tables, through the Trading API.
 *
 * syncEbayMessages(): GetMemberMessages over the last days — questions buyers asked about an item (before or after a
 * purchase) and the replies already given. One conversation per buyer and item. eBay system messages are not read.
 * sendApprovedEbayMessage(): sends ONE reply that staff approved, with AddMemberMessageRTQ (private, never public Q&A).
 * Token: EBAY_SUPPORT_TOKEN (Auth'n'Auth user token of the seller, expires 25/06/2028), a Worker secret.
 */
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import { supportConversations, supportMessages } from '@/lib/db/schema'
import { generateId } from '@/lib/utils/id'

const TRADING_URL = 'https://api.ebay.com/ws/api.dll'
const SITE_IE = '205'
export const SELLER_ID = 'komputerzz'
const MAX_BODY = 2000

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

export function xmlUnescape(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
}

/** Text of the first <tag>…</tag> inside xml (no attributes expected in Trading API responses). */
export function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? xmlUnescape(m[1]).trim() : null
}

export function tags(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1])
}

export function ebayConversationKey(itemId: string | null, buyer: string): string {
  return `ebay-${itemId ?? 'noitem'}-${buyer.toLowerCase().replace(/[^a-z0-9._-]/g, '_')}`
}

export interface EbayExchange {
  itemId: string | null
  itemTitle: string | null
  messageId: string
  sender: string
  subject: string | null
  body: string
  responses: string[]
  createdAt: string
}

/** GetMemberMessages response → exchanges asked BY buyers (our own outgoing questions are skipped). */
export function parseMemberMessages(xml: string, seller = SELLER_ID): EbayExchange[] {
  const out: EbayExchange[] = []
  for (const ex of tags(xml, 'MemberMessageExchange')) {
    const q = tags(ex, 'Question')[0] ?? ''
    const sender = tag(q, 'SenderID')
    const messageId = tag(q, 'MessageID')
    if (!sender || !messageId || sender.toLowerCase() === seller.toLowerCase()) continue
    const item = tags(ex, 'Item')[0] ?? ''
    out.push({
      itemId: tag(item, 'ItemID'),
      itemTitle: tag(item, 'Title'),
      messageId,
      sender,
      subject: tag(q, 'Subject'),
      body: tag(q, 'Body') ?? '',
      responses: tags(ex, 'Response').map((r) => xmlUnescape(r).trim()).filter(Boolean),
      createdAt: tag(ex, 'CreationDate') ?? new Date().toISOString(),
    })
  }
  return out
}

export function sameText(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
  return n(a) === n(b)
}

export function rtqBody(itemId: string, parentId: string, recipient: string, body: string): string {
  if (body.length > MAX_BODY) throw new Error(`eBay reply too long (${body.length} > ${MAX_BODY})`)
  return `<ItemID>${xmlEscape(itemId)}</ItemID><MemberMessage><Body>${xmlEscape(body)}</Body>`
    + `<DisplayToPublic>false</DisplayToPublic><EmailCopyToSender>false</EmailCopyToSender>`
    + `<ParentMessageID>${xmlEscape(parentId)}</ParentMessageID><RecipientID>${xmlEscape(recipient)}</RecipientID></MemberMessage>`
}

// ---------------------------------------------------------------------------
// Trading API
// ---------------------------------------------------------------------------

async function trading(call: string, inner: string): Promise<string> {
  const token = process.env.EBAY_SUPPORT_TOKEN
  if (!token) throw new Error('EBAY_SUPPORT_TOKEN is not set')
  const xml = `<?xml version="1.0" encoding="utf-8"?><${call}Request xmlns="urn:ebay:apis:eBLBaseComponents">`
    + `<RequesterCredentials><eBayAuthToken>${xmlEscape(token)}</eBayAuthToken></RequesterCredentials>`
    + `<ErrorLanguage>en_GB</ErrorLanguage>${inner}</${call}Request>`
  const res = await fetch(TRADING_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml', 'X-EBAY-API-CALL-NAME': call, 'X-EBAY-API-SITEID': SITE_IE,
      'X-EBAY-API-COMPATIBILITY-LEVEL': '1349',
    },
    body: xml,
  })
  const text = await res.text()
  const ack = tag(text, 'Ack')
  if (!res.ok || (ack !== 'Success' && ack !== 'Warning')) {
    throw new Error(`eBay ${call} ${res.status} ${ack ?? ''}: ${tag(text, 'LongMessage') ?? tag(text, 'ShortMessage') ?? text.slice(0, 200)}`)
  }
  return text
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

export async function syncEbayMessages(days = 14) {
  const summary = { conversations: 0, newMessages: 0 } as { conversations: number; newMessages: number; error?: string }
  try {
    const end = new Date()
    const start = new Date(end.getTime() - days * 86400_000)
    const exchanges: EbayExchange[] = []
    for (let page = 1; page <= 5; page++) {
      const xml = await trading('GetMemberMessages', `<MailMessageType>All</MailMessageType>`
        + `<StartCreationTime>${start.toISOString()}</StartCreationTime><EndCreationTime>${end.toISOString()}</EndCreationTime>`
        + `<Pagination><EntriesPerPage>100</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination>`)
      exchanges.push(...parseMemberMessages(xml))
      if (tag(xml, 'HasMoreItems') !== 'true') break
    }
    exchanges.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const touched = new Set<string>()
    for (const ex of exchanges) {
      const id = ebayConversationKey(ex.itemId, ex.sender)
      const now = new Date().toISOString()
      let conv = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, id) })
      if (!conv) {
        await db.insert(supportConversations).values({
          id, channel: 'ebay', shopRegion: 'IE', externalId: `${ex.itemId ?? ''}|${ex.sender}`, buyerLabel: ex.sender,
          status: 'open', lastMessageAt: ex.createdAt, createdAt: ex.createdAt, updatedAt: now,
        })
        conv = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, id) })
      }
      const existing = await db.query.supportMessages.findMany({ where: eq(supportMessages.conversationId, id) })
      let newIn = false
      if (!existing.some((m) => m.externalId === ex.messageId)) {
        const body = [ex.itemTitle ? `[item ${ex.itemId}: ${ex.itemTitle}]` : null, ex.subject && !/^(re:|question)/i.test(ex.subject) ? ex.subject : null, ex.body]
          .filter(Boolean).join('\n')
        await db.insert(supportMessages).values({
          id: generateId(), conversationId: id, direction: 'in', body: body || '[empty]', status: 'received',
          externalId: ex.messageId, senderRole: 'BUYER', messageType: 'EBAY_MEMBER_MESSAGE', createdAt: ex.createdAt, updatedAt: now,
        })
        summary.newMessages++
        newIn = true
      }
      // Replies already given (from eBay's site or by the agent): stored once, never handled again.
      for (const [i, r] of ex.responses.entries()) {
        const rid = `${ex.messageId}-r${i}`
        if (existing.some((m) => m.externalId === rid || (m.direction === 'out' && sameText(m.body, r)))) continue
        await db.insert(supportMessages).values({
          id: generateId(), conversationId: id, direction: 'out', body: r, status: 'sent', externalId: rid,
          senderRole: 'SHOP', messageType: 'EBAY_MEMBER_MESSAGE', sentAt: now, handledAt: now, createdAt: now, updatedAt: now,
        })
        summary.newMessages++
      }
      if (newIn) {
        touched.add(id)
        await db.update(supportConversations).set({
          lastMessageAt: conv?.lastMessageAt && conv.lastMessageAt > ex.createdAt ? conv.lastMessageAt : ex.createdAt,
          ...(conv && ['answered', 'closed'].includes(conv.status) ? { status: 'open' } : {}),
          updatedAt: now,
        }).where(eq(supportConversations.id, id))
      }
    }
    summary.conversations = touched.size
  } catch (err) {
    summary.error = err instanceof Error ? err.message.slice(0, 300) : 'unknown error'
  }
  return summary
}

// ---------------------------------------------------------------------------
// Send (approved drafts only)
// ---------------------------------------------------------------------------

export async function sendApprovedEbayMessage(messageId: string) {
  const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, messageId) })
  if (!msg) throw new Error(`Message ${messageId} not found`)
  if (msg.direction !== 'out' || msg.status !== 'approved') throw new Error(`Only approved replies can be sent (status: ${msg.status})`)
  const conv = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, msg.conversationId) })
  if (!conv || conv.channel !== 'ebay') throw new Error('Not an eBay conversation')
  const [itemId, buyer] = conv.externalId.split('|')
  if (!itemId || !buyer) throw new Error('eBay conversation without item: reply on eBay directly')
  const lastIn = (await db.query.supportMessages.findMany({ where: eq(supportMessages.conversationId, conv.id) }))
    .filter((m) => m.direction === 'in' && m.externalId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).pop()
  if (!lastIn?.externalId) throw new Error('No buyer message to reply to')
  const body = rtqBody(itemId, lastIn.externalId, buyer, msg.body)   // validates length before claiming
  const now = new Date().toISOString()
  const claimed = await db.update(supportMessages).set({ status: 'sending', updatedAt: now })
    .where(and(eq(supportMessages.id, messageId), eq(supportMessages.status, 'approved'))).returning({ id: supportMessages.id })
  if (!claimed.length) throw new Error('Message was changed meanwhile')
  try {
    await trading('AddMemberMessageRTQ', body)
    await db.update(supportMessages).set({
      status: 'sent', senderRole: 'AGENT', messageType: 'EBAY_MEMBER_MESSAGE', sentAt: now, updatedAt: now,
    }).where(eq(supportMessages.id, messageId))
    await db.update(supportConversations).set({ status: 'answered', lastMessageAt: now, updatedAt: now })
      .where(eq(supportConversations.id, conv.id))
    return { id: messageId, status: 'sent', externalId: null }
  } catch (err) {
    await db.update(supportMessages).set({ status: 'approved', updatedAt: new Date().toISOString() })
      .where(eq(supportMessages.id, messageId))
    throw err
  }
}

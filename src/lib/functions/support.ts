/**
 * Customer-support inbox.
 *
 * The support agent (VPS) stores buyer messages and its draft replies here; staff review each draft in /support
 * and approve or reject it. Approved drafts are sent by the agent, never from this app. A draft edited by staff
 * stays a draft until approved. Sent messages are immutable.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import { supportConversations, supportMessages } from '@/lib/db/schema'

export const SUPPORT_STATUSES = ['open', 'draft_ready', 'needs_human', 'answered', 'closed'] as const
export type SupportStatus = (typeof SUPPORT_STATUSES)[number]
export type DraftAction = 'approve' | 'reject'

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

/** Status a draft moves to after a staff action, or null if the action is not allowed from `current`. */
export function nextDraftStatus(current: string, action: DraftAction | 'edit'): 'draft' | 'approved' | 'rejected' | null {
  if (current === 'sent' || current === 'received' || current === 'sending') return null
  if (action === 'edit') return current === 'rejected' ? null : 'draft'
  if (action === 'approve') return current === 'draft' ? 'approved' : null
  if (action === 'reject') return current === 'draft' || current === 'approved' ? 'rejected' : null
  return null
}

/** Conversation status once one of its drafts changed: approved → waits for the agent to send; rejected → a human answers. */
export function conversationStatusAfter(draftStatus: 'draft' | 'approved' | 'rejected'): SupportStatus {
  return draftStatus === 'rejected' ? 'needs_human' : 'draft_ready'
}

export function parseFlags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function listConversations(statuses?: SupportStatus[]) {
  const rows = await db.select().from(supportConversations)
    .where(statuses?.length ? inArray(supportConversations.status, statuses) : undefined)
    .orderBy(desc(supportConversations.lastMessageAt))
    .limit(200)
  return rows
}

export async function getConversation(id: string) {
  const conversation = await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, id) })
  if (!conversation) return null
  const messages = await db.select().from(supportMessages)
    .where(eq(supportMessages.conversationId, id))
    .orderBy(asc(supportMessages.createdAt))
  return { conversation, messages: messages.map((m) => ({ ...m, filterFlags: parseFlags(m.filterFlags) })) }
}

/** Staff action on an outgoing draft: edit its text, approve or reject it. */
export async function updateDraft(id: string, change: { body?: string; action?: DraftAction }) {
  const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, id) })
  if (!msg) throw new Error(`Message ${id} not found`)
  if (msg.direction !== 'out') throw new Error('Only outgoing drafts can be changed')
  let status = msg.status
  if (change.body !== undefined) {
    const s = nextDraftStatus(status, 'edit')
    if (!s) throw new Error(`A ${status} message cannot be edited`)
    status = s
  }
  if (change.action) {
    const s = nextDraftStatus(status, change.action)
    if (!s) throw new Error(`Cannot ${change.action} a ${status} message`)
    status = s
  }
  const now = new Date().toISOString()
  await db.update(supportMessages)
    .set({ ...(change.body !== undefined ? { body: change.body } : {}), status, updatedAt: now })
    .where(and(eq(supportMessages.id, id), eq(supportMessages.status, msg.status)))
  await db.update(supportConversations)
    .set({ status: conversationStatusAfter(status as 'draft' | 'approved' | 'rejected'), updatedAt: now })
    .where(eq(supportConversations.id, msg.conversationId))
  return { id, status }
}

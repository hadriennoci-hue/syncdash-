import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { sendApprovedTiktokMessage } from '@/lib/functions/support-tiktok'
import { sendApprovedEbayMessage } from '@/lib/functions/support-ebay'
import { db } from '@/lib/db/client'
import { supportConversations, supportMessages } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'

/** POST /api/support/messages/{id}/send — send one reply that staff approved, on TikTok Shop or eBay. Nothing else can be sent. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  try {
    const msg = await db.query.supportMessages.findFirst({ where: eq(supportMessages.id, params.id) })
    const conv = msg && await db.query.supportConversations.findFirst({ where: eq(supportConversations.id, msg.conversationId) })
    if (conv?.channel === 'ebay') return apiResponse(await sendApprovedEbayMessage(params.id))
    return apiResponse(await sendApprovedTiktokMessage(params.id))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

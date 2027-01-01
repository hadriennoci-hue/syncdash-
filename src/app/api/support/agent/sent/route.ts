import { NextRequest } from 'next/server'
import { z } from 'zod'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { markSentExternally } from '@/lib/functions/support-agent'

/** POST /api/support/agent/sent {messageId, externalId} — an approved EMAIL reply was sent by the agent over SMTP. */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const parsed = z.object({ messageId: z.string().min(1).max(100), externalId: z.string().max(300).nullable() })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError('VALIDATION_ERROR', parsed.error.message, 400)
  try {
    return apiResponse(await markSentExternally(parsed.data.messageId, parsed.data.externalId))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

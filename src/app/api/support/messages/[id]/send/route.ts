import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { sendApprovedTiktokMessage } from '@/lib/functions/support-tiktok'

/** POST /api/support/messages/{id}/send — send one reply that staff approved, on TikTok Shop. Nothing else can be sent. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  try {
    return apiResponse(await sendApprovedTiktokMessage(params.id))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { conversationOrder } from '@/lib/functions/support-agent'

/** GET /api/support/agent/conversations/{id}/order — delivery facts of the order linked to this conversation. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  try {
    return apiResponse({ order: await conversationOrder(params.id) })
  } catch (err) {
    return apiError('TIKTOK_API_ERROR', err instanceof Error ? err.message : 'Unknown error', 502)
  }
}

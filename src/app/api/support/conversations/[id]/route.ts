import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { getConversation } from '@/lib/functions/support'

/** GET /api/support/conversations/{id} — the conversation and its messages (oldest first). */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const found = await getConversation(params.id)
  if (!found) return apiError('NOT_FOUND', `Conversation ${params.id} not found`, 404)
  return apiResponse(found)
}

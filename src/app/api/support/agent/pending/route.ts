import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { listPending } from '@/lib/functions/support-agent'

/** GET /api/support/agent/pending — buyer messages not handled yet, grouped by conversation, with recent history. */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  return apiResponse({ conversations: await listPending() })
}

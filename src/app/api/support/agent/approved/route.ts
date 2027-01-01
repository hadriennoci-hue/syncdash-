import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { listApproved } from '@/lib/functions/support-agent'

/** GET /api/support/agent/approved — replies approved by staff and waiting to be sent. */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  return apiResponse({ messages: await listApproved() })
}

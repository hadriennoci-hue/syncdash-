import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { listFinished } from '@/lib/functions/support-agent'

/** GET /api/support/agent/finished[?idle=30] — conversations silent for `idle` minutes, not reported yet. */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const idle = Math.min(Math.max(Number(req.nextUrl.searchParams.get('idle') ?? 30) || 30, 5), 1440)
  return apiResponse({ conversations: await listFinished(idle) })
}

import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { listConversations, SUPPORT_STATUSES, type SupportStatus } from '@/lib/functions/support'

/** GET /api/support/conversations[?status=needs_human,draft_ready] — latest 200 conversations. */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const statuses = (req.nextUrl.searchParams.get('status') ?? '')
    .split(',').map((s) => s.trim())
    .filter((s): s is SupportStatus => (SUPPORT_STATUSES as readonly string[]).includes(s))
  return apiResponse({ conversations: await listConversations(statuses) })
}

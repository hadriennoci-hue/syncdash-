import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { syncTiktokConversations } from '@/lib/functions/support-tiktok'

/** POST /api/support/sync/tiktok — pull recent TikTok Shop buyer conversations (4 shops) into the support inbox. */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  return apiResponse({ shops: await syncTiktokConversations() })
}

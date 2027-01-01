import { NextRequest } from 'next/server'
import { z } from 'zod'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { markReported } from '@/lib/functions/support-agent'

/** POST /api/support/agent/reported {ids} — these finished conversations were sent to Hadrien on Telegram. */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const parsed = z.object({ ids: z.array(z.string().min(1).max(200)).max(100) }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError('VALIDATION_ERROR', parsed.error.message, 400)
  return apiResponse(await markReported(parsed.data.ids))
}

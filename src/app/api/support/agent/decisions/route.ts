import { NextRequest } from 'next/server'
import { z } from 'zod'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { ALERTS, recordDecision } from '@/lib/functions/support-agent'

const schema = z.object({
  messageId: z.string().min(1).max(100),
  category: z.string().trim().min(1).max(40),
  language: z.string().trim().max(10),
  translationFr: z.string().max(5000).nullish(),
  escalation: z.string().trim().max(300).nullish(),
  alert: z.enum(ALERTS).nullish(),
  draft: z.object({ body: z.string().trim().min(1).max(2000), filterFlags: z.array(z.string().max(40)).max(20).optional(), translationFr: z.string().max(5000).nullish() }).nullish(),
})

/** POST /api/support/agent/decisions — the agent's result for one buyer message (draft stays a draft until staff approve). */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError('VALIDATION_ERROR', parsed.error.message, 400)
  try {
    return apiResponse(await recordDecision(parsed.data))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

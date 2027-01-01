import { NextRequest } from 'next/server'
import { z } from 'zod'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { updateDraft } from '@/lib/functions/support'

const schema = z.object({
  body: z.string().trim().min(1).max(2000).optional(),
  action: z.enum(['approve', 'reject']).optional(),
}).refine((v) => v.body !== undefined || v.action !== undefined, 'body or action required')

/**
 * PATCH /api/support/messages/{id} — staff edit, approve or reject a draft reply.
 * Staff only (CF Access or admin token): agent tokens cannot approve their own drafts.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError('VALIDATION_ERROR', parsed.error.message, 400)
  try {
    return apiResponse(await updateDraft(params.id, parsed.data))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { digestSince } from '@/lib/functions/support-agent'

/** GET /api/support/agent/digest?since=ISO — conversations touched since then (daily 17:00 email, weekly summary). */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const since = req.nextUrl.searchParams.get('since') ?? ''
  if (Number.isNaN(Date.parse(since))) return apiError('VALIDATION_ERROR', 'since must be an ISO date', 400)
  return apiResponse({ conversations: await digestSince(new Date(since).toISOString()) })
}

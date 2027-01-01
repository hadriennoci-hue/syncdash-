import { NextRequest } from 'next/server'
import { verifyBearer, bearerRole } from '@/lib/auth/bearer'
import { apiResponse, apiError } from '@/lib/utils/api-response'
import { tiktokApiCall, isReadOnlyTiktokCall, isDraftTiktokCall } from '@/lib/functions/tiktok-api'

/**
 * POST /api/tiktok/call — generic signed TikTok API call, through Wizhard (bearer-protected).
 * Body: { path, method?, query?, body?, useShopCipher?, shopRegion? }. For iterating on TikTok endpoints.
 * shopRegion (IE default, or FR/ES/IT) picks which authorized shop's cipher is added.
 */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowReadOnly: true })
  if (auth) return auth
  let input: { path?: string; method?: 'GET' | 'POST' | 'PUT'; query?: Record<string, string>; body?: unknown; useShopCipher?: boolean; shopRegion?: string }
  try {
    input = await req.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Expected JSON body', 400)
  }
  if (!input.path) return apiError('VALIDATION_ERROR', 'path is required', 400)
  const role = bearerRole(req)
  // Buyer conversations are personal data: only staff and the admin token read them here (the support agent uses
  // /api/support routes).
  if ((role === 'readonly' || role === 'editor') && input.path.startsWith('/customer_service')) {
    return apiError('FORBIDDEN', 'Customer-service data is not available to this token', 403)
  }
  if (role === 'readonly' && !isReadOnlyTiktokCall(input.path, input.method)) {
    return apiError('FORBIDDEN', 'Read-only token: only GET calls and POST search endpoints are allowed', 403)
  }
  if (role === 'editor' && !isReadOnlyTiktokCall(input.path, input.method) && !isDraftTiktokCall(input.path, input.method, input.body)) {
    return apiError('FORBIDDEN', 'Editor token: only reads and product drafts saved AS_DRAFT are allowed', 403)
  }
  try {
    const data = await tiktokApiCall(input.path, {
      method: input.method,
      query: input.query,
      body: input.body,
      useShopCipher: input.useShopCipher,
      shopRegion: input.shopRegion,
    })
    return apiResponse({ data })
  } catch (err) {
    return apiError('TIKTOK_API_ERROR', err instanceof Error ? err.message : 'Unknown error', 502)
  }
}

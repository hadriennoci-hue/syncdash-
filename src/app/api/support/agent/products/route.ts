import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { listSupportProducts } from '@/lib/functions/support-agent'

/** GET /api/support/agent/products — catalogue facts of the products sold on TikTok Shop (knowledge layer 1). */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  return apiResponse({ products: await listSupportProducts() })
}

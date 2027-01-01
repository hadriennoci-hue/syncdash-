import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import { syncEbayMessages } from '@/lib/functions/support-ebay'

/** POST /api/support/sync/ebay — pull recent eBay buyer messages (seller komputerzz) into the support inbox. */
export async function POST(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  return apiResponse({ ebay: await syncEbayMessages() })
}

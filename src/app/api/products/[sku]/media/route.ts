import { NextRequest } from 'next/server'
import { and, asc, eq } from 'drizzle-orm'

import { verifyBearer } from '@/lib/auth/bearer'
import { db } from '@/lib/db/client'
import { productMedia, products } from '@/lib/db/schema'
import { apiError, apiResponse } from '@/lib/utils/api-response'

/**
 * GET /api/products/{sku}/media[?kind=photo|video|doc][&variant=std|tiktok|cutout]
 * The product's media library (HD photos, videos, TikTok 9:16, cut-outs, documents).
 * Read-only and never pushed to a channel: listing images stay in /images.
 */
export async function GET(req: NextRequest, { params }: { params: { sku: string } }) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const product = await db.query.products.findFirst({ where: eq(products.id, params.sku), columns: { id: true } })
  if (!product) return apiError('NOT_FOUND', `Product ${params.sku} not found`, 404)
  const kind = req.nextUrl.searchParams.get('kind')
  const variant = req.nextUrl.searchParams.get('variant')
  const where = [eq(productMedia.productId, params.sku)]
  if (kind) where.push(eq(productMedia.kind, kind))
  if (variant) where.push(eq(productMedia.variant, variant))
  const media = await db.select().from(productMedia).where(and(...where))
    .orderBy(asc(productMedia.kind), asc(productMedia.variant), asc(productMedia.sort))
  return apiResponse({ productId: params.sku, count: media.length, media })
}

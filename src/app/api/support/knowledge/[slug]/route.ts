import { NextRequest } from 'next/server'
import { z } from 'zod'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import {
  getKnowledge, KNOWLEDGE_CHANNELS, KNOWLEDGE_LAYERS, LANG_RE, SLUG_RE, upsertKnowledge,
} from '@/lib/functions/support-knowledge'

function lang(req: NextRequest): string | null {
  const l = req.nextUrl.searchParams.get('language') ?? 'en'
  return LANG_RE.test(l) ? l : null
}

/** GET /api/support/knowledge/{slug}[?language=fr] — one entry with its version history. */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const language = lang(req)
  if (!SLUG_RE.test(params.slug) || !language) return apiError('VALIDATION_ERROR', 'Invalid slug or language', 400)
  const found = await getKnowledge(params.slug, language)
  if (!found) return apiError('NOT_FOUND', `${params.slug}:${language} not found`, 404)
  return apiResponse(found)
}

const schema = z.object({
  layer: z.enum(KNOWLEDGE_LAYERS),
  channel: z.enum(KNOWLEDGE_CHANNELS).default('all'),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20000),
  source: z.string().trim().max(500).nullish(),
  status: z.enum(['active', 'archived']).default('active'),
  note: z.string().trim().max(500).nullish(),
  updatedBy: z.string().trim().max(100).nullish(),
})

/**
 * PUT /api/support/knowledge/{slug}[?language=fr] — create or update an entry (new version, old one kept).
 * Staff only (CF Access or admin token): the agent's read-only and editor tokens cannot change its own knowledge.
 */
export async function PUT(req: NextRequest, { params }: { params: { slug: string } }) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const language = lang(req)
  if (!SLUG_RE.test(params.slug) || !language) return apiError('VALIDATION_ERROR', 'Invalid slug or language', 400)
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError('VALIDATION_ERROR', parsed.error.message, 400)
  try {
    return apiResponse(await upsertKnowledge(params.slug, language, parsed.data))
  } catch (err) {
    return apiError('CONFLICT', err instanceof Error ? err.message : 'Unknown error', 409)
  }
}

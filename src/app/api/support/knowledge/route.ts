import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiResponse } from '@/lib/utils/api-response'
import {
  KNOWLEDGE_CHANNELS, KNOWLEDGE_LAYERS, LANG_RE, listKnowledge, type KnowledgeChannel, type KnowledgeLayer,
} from '@/lib/functions/support-knowledge'

/**
 * GET /api/support/knowledge[?layer=policy&channel=tiktok&language=en&archived=1]
 * Read by the support agent (read-only token) and the /support/knowledge page.
 */
export async function GET(req: NextRequest) {
  const auth = verifyBearer(req, { allowSupport: true })
  if (auth) return auth
  const sp = req.nextUrl.searchParams
  const layer = sp.get('layer')
  const channel = sp.get('channel')
  const language = sp.get('language')
  return apiResponse({
    entries: await listKnowledge({
      layer: (KNOWLEDGE_LAYERS as readonly string[]).includes(layer ?? '') ? (layer as KnowledgeLayer) : undefined,
      channel: (KNOWLEDGE_CHANNELS as readonly string[]).includes(channel ?? '') ? (channel as KnowledgeChannel) : undefined,
      language: language && LANG_RE.test(language) ? language : undefined,
      includeArchived: sp.get('archived') === '1',
    }),
  })
}

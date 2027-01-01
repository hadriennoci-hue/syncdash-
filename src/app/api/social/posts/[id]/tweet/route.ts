import { NextRequest } from 'next/server'
import { verifyBearer } from '@/lib/auth/bearer'
import { apiError, apiResponse } from '@/lib/utils/api-response'
import { deletePublishedTweet } from '@/lib/functions/social-publish'

/** DELETE /api/social/posts/{postPk}/tweet — delete the published tweet on X (admin token only). */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = verifyBearer(req)
  if (auth) return auth
  const postPk = Number(params.id)
  if (!Number.isInteger(postPk) || postPk <= 0) return apiError('VALIDATION_ERROR', 'invalid post id', 400)
  try {
    return apiResponse(await deletePublishedTweet(postPk))
  } catch (err) {
    return apiError('X_API_ERROR', err instanceof Error ? err.message : 'Unknown error', 502)
  }
}

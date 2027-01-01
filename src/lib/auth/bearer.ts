import { NextRequest, NextResponse } from 'next/server'

export type BearerRole = 'admin' | 'editor' | 'readonly' | 'support'

/**
 * Which agent token was presented: AGENT_BEARER_TOKEN (admin, read/write),
 * AGENT_EDITOR_TOKEN (reads + a few opted-in writes: prices, TikTok drafts, image uploads)
 * or AGENT_READONLY_TOKEN (read-only). Null when absent or unknown.
 */
export function bearerRole(req: NextRequest): BearerRole | null {
  const authHeader = req.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null
  const provided = authHeader.slice(7)
  const admin = process.env.AGENT_BEARER_TOKEN
  const editor = process.env.AGENT_EDITOR_TOKEN
  const readonly = process.env.AGENT_READONLY_TOKEN
  const support = process.env.AGENT_SUPPORT_TOKEN
  if (admin && provided === admin) return 'admin'
  if (support && provided === support) return 'support'
  if (editor && provided === editor) return 'editor'
  if (readonly && provided === readonly) return 'readonly'
  return null
}

const READ_METHODS = new Set(['GET', 'HEAD'])

/**
 * Auth guard for agent API routes.
 * - CF Access users and the admin token: everything.
 * - The read-only token: GET/HEAD only, unless the route opts in with `allowReadOnly`
 *   (a POST route that is itself read-only or checks the request further).
 * - The editor token: what the read-only token may do, plus routes that opt in with `allowEditor`
 *   (they must limit the write themselves, e.g. TikTok drafts only).
 * - The support token (AGENT_SUPPORT_TOKEN, support agent on the VPS): only routes that opt in with `allowSupport`.
 */
export function verifyBearer(
  req: NextRequest,
  opts: { allowReadOnly?: boolean; allowEditor?: boolean; allowSupport?: boolean } = {},
): NextResponse | null {
  const cfAccessEmail = req.headers.get('cf-access-authenticated-user-email')
  if (cfAccessEmail) {
    return null
  }

  const authHeader = req.headers.get('authorization')
  const token = process.env.AGENT_BEARER_TOKEN

  if (!token) {
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: 'AGENT_BEARER_TOKEN not configured' } },
      { status: 500 }
    )
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Missing Authorization header' } },
      { status: 401 }
    )
  }

  const role = bearerRole(req)
  if (role === 'admin') return null
  // The support agent's token (VPS) reaches only routes that opt in; everything else, reads included, is refused.
  if (role === 'support') {
    if (opts.allowSupport) return null
    return NextResponse.json(
      { error: { code: 'FORBIDDEN', message: 'Support token: only /api/support agent routes are allowed' } },
      { status: 403 }
    )
  }
  if (role === 'readonly' || role === 'editor') {
    if (READ_METHODS.has(req.method.toUpperCase()) || opts.allowReadOnly) return null
    if (role === 'editor' && opts.allowEditor) return null
    return NextResponse.json(
      { error: { code: 'FORBIDDEN', message: `${role === 'editor' ? 'Editor' : 'Read-only'} token: this write is not allowed` } },
      { status: 403 }
    )
  }

  return NextResponse.json(
    { error: { code: 'UNAUTHORIZED', message: 'Invalid token' } },
    { status: 401 }
  )
}

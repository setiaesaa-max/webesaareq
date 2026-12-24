import { getUser } from '@/lib/auth'
import { ensurePushSchema, exec } from '@/lib/db'

export const runtime = 'nodejs'

const endpointHosts = ['push.services.mozilla.com', 'push.apple.com']
const keyPattern = /^[A-Za-z0-9_-]{16,200}$/

type SubscriptionPayload = {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false

  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

function isTrustedEndpoint(endpoint: string) {
  if (endpoint.length > 2048) return false

  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
    return url.hostname === 'fcm.googleapis.com' || endpointHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
  } catch {
    return false
  }
}

function parseSubscription(value: unknown): SubscriptionPayload | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  if (typeof candidate.endpoint !== 'string' || !isTrustedEndpoint(candidate.endpoint)) return null
  if (typeof candidate.keys !== 'object' || candidate.keys === null || Array.isArray(candidate.keys)) return null

  const keys = candidate.keys as Record<string, unknown>
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return null
  if (!keyPattern.test(keys.p256dh) || !keyPattern.test(keys.auth)) return null

  return { endpoint: candidate.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: 'Origin tidak valid' }, { status: 403 })
  if (Number(request.headers.get('content-length') ?? 0) > 8192) return Response.json({ error: 'Data terlalu besar' }, { status: 413 })

  const user = await getUser()
  if (!user) return Response.json({ error: 'Harus login untuk mengaktifkan notifikasi' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const subscription = parseSubscription(body)
  if (!subscription) return Response.json({ error: 'Subscription notifikasi tidak valid' }, { status: 400 })

  await ensurePushSchema()
  await exec(
    'INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth, updated_at) VALUES($1, $2, $3, $4, now()) ON CONFLICT(endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now()',
    [user.id, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth],
  )

  return Response.json({ ok: true })
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: 'Origin tidak valid' }, { status: 403 })

  const user = await getUser()
  if (!user) return Response.json({ error: 'Harus login untuk mengelola notifikasi' }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return Response.json({ error: 'Subscription notifikasi tidak valid' }, { status: 400 })
  }

  const endpoint = (body as Record<string, unknown>).endpoint
  if (typeof endpoint !== 'string' || !isTrustedEndpoint(endpoint)) {
    return Response.json({ error: 'Subscription notifikasi tidak valid' }, { status: 400 })
  }

  await ensurePushSchema()
  await exec('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [user.id, endpoint])
  return Response.json({ ok: true })
}

import 'server-only'
import { sendNotification } from 'web-push'
import { ensurePushSchema, exec, query } from './db'

export type PushDeliveryResult = {
  configured: boolean
  sent: number
  expired: number
  failed: number
}

type StoredSubscription = {
  endpoint: string
  p256dh: string
  auth: string
}

type VapidDetails = {
  subject: string
  publicKey: string
  privateKey: string
}

function getVapidDetails(): VapidDetails | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  const configuredSubject = process.env.VAPID_SUBJECT?.trim()
  const deploymentHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || process.env.V0_RUNTIME_URL
  const normalizedHost = deploymentHost?.replace(/^https?:\/\//i, '').split('/')[0]
  const subject = configuredSubject || (normalizedHost ? `https://${normalizedHost}` : '')

  if (!publicKey || !privateKey || !subject) return null
  return { subject, publicKey, privateKey }
}

export function getVapidPublicKey() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  return publicKey && privateKey ? publicKey : null
}

export function isPushConfigured() {
  return getVapidDetails() !== null
}

function safePath(path: string) {
  return path.startsWith('/') && !path.startsWith('//') ? path : '/dashboard'
}

function truncate(value: string, limit: number) {
  return Array.from(value.trim()).slice(0, limit).join('')
}

async function deliverPush(subscriptions: StoredSubscription[], title: string, body: string, url: string): Promise<PushDeliveryResult> {
  const vapidDetails = getVapidDetails()
  if (!vapidDetails) return { configured: false, sent: 0, expired: 0, failed: 0 }

  const payload = JSON.stringify({
    title: truncate(title, 100),
    body: truncate(body, 320),
    url: safePath(url),
    icon: '/icon-192.png',
    badge: '/favicon-32.png',
  })
  let sent = 0
  let expired = 0
  let failed = 0

  for (let offset = 0; offset < subscriptions.length; offset += 25) {
    const batch = subscriptions.slice(offset, offset + 25)
    const results = await Promise.allSettled(
      batch.map((subscription) =>
        sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
          { vapidDetails, TTL: 60 * 60 * 12, urgency: 'high' },
        ),
      ),
    )

    for (const [index, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        sent += 1
        continue
      }

      const statusCode = (result.reason as { statusCode?: number } | undefined)?.statusCode
      if (statusCode === 404 || statusCode === 410) {
        try {
          await exec('DELETE FROM push_subscriptions WHERE endpoint = $1', [batch[index].endpoint])
          expired += 1
        } catch {
          failed += 1
        }
      } else {
        failed += 1
      }
    }
  }

  return { configured: true, sent, expired, failed }
}

export async function sendPushToAll(title: string, body: string, url = '/dashboard') {
  if (!getVapidDetails()) return { configured: false, sent: 0, expired: 0, failed: 0 }
  await ensurePushSchema()
  const subscriptions = await query<StoredSubscription>('SELECT endpoint, p256dh, auth FROM push_subscriptions')
  return deliverPush(subscriptions, title, body, url)
}

export async function sendPushToUser(userId: number, title: string, body: string, url: string) {
  if (!getVapidDetails()) return { configured: false, sent: 0, expired: 0, failed: 0 }
  await ensurePushSchema()
  const subscriptions = await query<StoredSubscription>(
    'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
    [userId],
  )
  return deliverPush(subscriptions, title, body, url)
}

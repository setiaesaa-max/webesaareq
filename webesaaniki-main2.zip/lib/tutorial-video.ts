import 'server-only'
import { del } from '@vercel/blob'
import { exec, one } from './db'

export type Slot = 'tutorial' | 'dashboard'
export type TutorialVideo = { url: string; name: string }

const KEYS: Record<Slot, string> = { tutorial: 'tutorial_video', dashboard: 'dashboard_video' }
const token = process.env.VIDEO_READ_WRITE_TOKEN

export const isSlot = (v: unknown): v is Slot => v === 'tutorial' || v === 'dashboard'

export async function getVideo(slot: Slot): Promise<TutorialVideo | null> {
  const row = await one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', [KEYS[slot]])
  if (!row) return null
  try {
    const v = JSON.parse(row.value)
    return typeof v?.url === 'string' ? { url: v.url, name: String(v.name ?? 'Video') } : null
  } catch {
    return null
  }
}

export async function getAllVideos() {
  const [tutorial, dashboard] = await Promise.all([getVideo('tutorial'), getVideo('dashboard')])
  return { tutorial, dashboard }
}

// Hanya terima URL dari Vercel Blob
export function isBlobUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com')
  } catch {
    return false
  }
}

export async function saveVideo(slot: Slot, video: TutorialVideo) {
  const old = await getVideo(slot)
  await exec(
    'INSERT INTO app_content(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [KEYS[slot], JSON.stringify(video)],
  )
  if (old && old.url !== video.url) await del(old.url, { token }).catch(() => {})
}

export async function removeVideo(slot: Slot) {
  const old = await getVideo(slot)
  await exec('DELETE FROM app_content WHERE key = $1', [KEYS[slot]])
  if (old) await del(old.url, { token }).catch((e) => console.error('[video] del blob failed:', e))
}

// Perlindungan CSRF: cookie sesi memakai SameSite=None, jadi pastikan request berasal dari situs sendiri.
export function isSameOrigin(request: Request) {
  const site = request.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'

  const origin = request.headers.get('origin')
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim()
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

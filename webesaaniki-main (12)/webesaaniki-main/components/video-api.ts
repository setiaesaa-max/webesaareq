import { upload } from '@vercel/blob/client'

export type Slot = 'tutorial' | 'dashboard'
export type Video = { url: string; name: string }
export type VideosData = { videos: Record<Slot, Video | null>; isAdmin: boolean }

export const VIDEOS_KEY = '/api/tutorial-video'

export const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then((r) => r.json() as Promise<VideosData>)

const MAX_BYTES = 200 * 1024 * 1024

export async function uploadVideo(slot: Slot, file: File, onProgress: (percent: number) => void) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) throw new Error('Gunakan file MP4, WebM, atau MOV.')
  if (file.size > MAX_BYTES) throw new Error('Ukuran video maksimal 200 MB.')

  const blob = await upload(`${slot}/${file.name}`, file, {
    access: 'public',
    handleUploadUrl: '/api/tutorial-video/upload',
    multipart: true,
    onUploadProgress: ({ percentage }) => onProgress(Math.round(percentage)),
  })
  const res = await fetch(VIDEOS_KEY, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slot, url: blob.url, name: file.name }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Gagal menyimpan video.')
}

export async function deleteVideo(slot: Slot) {
  const res = await fetch(`${VIDEOS_KEY}?slot=${slot}`, { method: 'DELETE', cache: 'no-store' })
  if (!res.ok) {
    const msg = (await res.json().catch(() => null))?.error
    throw new Error(`${msg ?? 'Gagal menghapus video.'} (kode ${res.status})`)
  }
}

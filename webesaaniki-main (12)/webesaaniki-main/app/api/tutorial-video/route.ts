import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { getAllVideos, isBlobUrl, isSameOrigin, isSlot, removeVideo, saveVideo } from '@/lib/tutorial-video'

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

// Publik: boleh diakses tanpa login (halaman login & daftar juga memakainya).
export async function GET() {
  const [videos, user] = await Promise.all([getAllVideos(), getUser()])
  return NextResponse.json({ videos, isAdmin: user?.role === 'ADMIN' }, { headers: noStore })
}

// Admin: simpan URL video yang baru selesai di-upload ke Blob. Body: { slot, url, name }
export async function PUT(request: Request) {
  const user = await getUser()
  if (user?.role !== 'ADMIN' || !isSameOrigin(request)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  if (!isSlot(body?.slot)) return NextResponse.json({ error: 'Slot video tidak valid.' }, { status: 400 })
  if (!isBlobUrl(body?.url)) return NextResponse.json({ error: 'URL video tidak valid.' }, { status: 400 })
  const name = typeof body.name === 'string' ? body.name.slice(0, 120) : 'Video'
  await saveVideo(body.slot, { url: body.url, name })
  return NextResponse.json({ ok: true }, { headers: noStore })
}

// Admin: hapus video. Contoh: DELETE /api/tutorial-video?slot=dashboard
export async function DELETE(request: Request) {
  const user = await getUser()
  if (user?.role !== 'ADMIN' || !isSameOrigin(request)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 403 })
  }
  const slot = new URL(request.url).searchParams.get('slot')
  if (!isSlot(slot)) return NextResponse.json({ error: 'Slot video tidak valid.' }, { status: 400 })
  await removeVideo(slot)
  return NextResponse.json({ ok: true }, { headers: noStore })
}

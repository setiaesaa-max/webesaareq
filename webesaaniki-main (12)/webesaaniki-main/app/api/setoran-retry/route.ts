import { after, NextResponse } from 'next/server'
import { processSetoranQueue, requeueSystemErrors } from '@/lib/setoran-queue'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  await requeueSystemErrors()
  // Balas segera agar penjadwal tidak timeout; antrean tetap diproses setelahnya.
  after(() => processSetoranQueue())
  return NextResponse.json({ ok: true })
}

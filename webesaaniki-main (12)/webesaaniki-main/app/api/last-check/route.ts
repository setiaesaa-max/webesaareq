import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { getLastCheckBatch, processSetoranQueue } from '@/lib/setoran-queue'

export async function GET() {
  const user = await requireUser()
  const batch = await getLastCheckBatch(user.id)

  if (batch && (batch.status === 'QUEUED' || batch.status === 'PROCESSING')) {
    void processSetoranQueue()
  }

  return NextResponse.json({ batch })
}

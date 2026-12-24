import { NextResponse } from 'next/server'
import { pruneClosedNokosOrders } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const deletedOrders = await pruneClosedNokosOrders()
  return NextResponse.json({ deletedOrders })
}

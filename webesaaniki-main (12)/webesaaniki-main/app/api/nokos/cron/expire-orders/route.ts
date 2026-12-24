import { NextResponse } from 'next/server'
import { settleAllExpiredOrders } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization')
  if (process.env.CRON_SECRET && authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const settled = await settleAllExpiredOrders()
  return NextResponse.json({ settled })
}

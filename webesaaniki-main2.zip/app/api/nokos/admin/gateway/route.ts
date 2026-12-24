import { NextResponse } from 'next/server'
import { getSession } from '@/lib/nokos/server'
import { gatewayConfigured, getActiveGateway, isPaymentGateway, setActiveGateway } from '@/lib/nokos/gateway'

export const dynamic = 'force-dynamic'

async function adminOnly() {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  if (!session.user.admin) return NextResponse.json({ error: 'Akses admin diperlukan.' }, { status: 403 })
  return null
}

async function snapshot() {
  return {
    active: await getActiveGateway(),
    gateways: { buatqris: gatewayConfigured('buatqris'), kipay: gatewayConfigured('kipay') },
  }
}

export async function GET() {
  const denied = await adminOnly()
  if (denied) return denied
  try {
    return NextResponse.json(await snapshot())
  } catch {
    return NextResponse.json({ error: 'Pengaturan gateway belum dapat dimuat.' }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  const denied = await adminOnly()
  if (denied) return denied
  try {
    const body = await request.json() as { gateway?: unknown }
    if (!isPaymentGateway(body.gateway)) return NextResponse.json({ error: 'Gateway tidak dikenal.' }, { status: 400 })
    if (!gatewayConfigured(body.gateway)) {
      return NextResponse.json({ error: body.gateway === 'kipay' ? 'Kredensial KiPay belum diisi di environment (KIPAY_API_KEY).' : 'Kredensial BuatQris belum diisi di environment.' }, { status: 400 })
    }
    await setActiveGateway(body.gateway)
    return NextResponse.json(await snapshot())
  } catch {
    return NextResponse.json({ error: 'Gateway belum dapat diganti.' }, { status: 503 })
  }
}

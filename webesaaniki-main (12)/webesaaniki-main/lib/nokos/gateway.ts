import 'server-only'
import { eq } from 'drizzle-orm'
import { db, ensureNokosSchema } from '@/lib/nokos/db'
import { nokosSettings } from '@/lib/nokos/schema'
import { isBuatQrisConfigured } from '@/lib/nokos/buatqris'
import { isKipayConfigured } from '@/lib/nokos/kipay'

export type PaymentGateway = 'buatqris' | 'kipay'
export const PAYMENT_GATEWAYS: PaymentGateway[] = ['buatqris', 'kipay']
const GATEWAY_ROW_ID = 'payment_gateway'

export function isPaymentGateway(value: unknown): value is PaymentGateway {
  return value === 'buatqris' || value === 'kipay'
}

// Gateway yang sedang dipakai untuk deposit baru. Default: BuatQris (perilaku lama).
export async function getActiveGateway(): Promise<PaymentGateway> {
  try {
    await ensureNokosSchema()
    const [row] = await db.select({ providerConfig: nokosSettings.providerConfig }).from(nokosSettings).where(eq(nokosSettings.id, GATEWAY_ROW_ID)).limit(1)
    const value = (row?.providerConfig as Record<string, unknown> | undefined)?.gateway
    return isPaymentGateway(value) ? value : 'buatqris'
  } catch {
    return 'buatqris'
  }
}

export async function setActiveGateway(gateway: PaymentGateway) {
  await ensureNokosSchema()
  await db.insert(nokosSettings).values({ id: GATEWAY_ROW_ID, providerConfig: { gateway } }).onConflictDoUpdate({
    target: nokosSettings.id,
    set: { providerConfig: { gateway }, updatedAt: new Date() },
  })
}

export function gatewayConfigured(gateway: PaymentGateway) {
  return gateway === 'kipay' ? isKipayConfigured() : isBuatQrisConfigured()
}

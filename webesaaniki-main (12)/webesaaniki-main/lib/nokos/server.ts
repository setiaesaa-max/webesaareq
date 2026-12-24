import 'server-only'
import { getUser } from '@/lib/auth'
import { db, ensureNokosSchema } from '@/lib/nokos/db'
import { nokosOrders, nokosSettings, nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { openProviderConfig, requestLatestOtp, resolveOtpProviderConfig } from '@/lib/nokos/provider'
import { and, eq, inArray, lt, sql } from 'drizzle-orm'

// === TAMBAHAN CACHE - AMAN ===
let settingsCache: any = null
let settingsCacheWaktu = 0
const SETTINGS_TTL = 60000 // 60 detik

let schemaSudahDicek = false
async function ensureSchemaSekali() {
  if (schemaSudahDicek) return
  await ensureNokosSchema()
  schemaSudahDicek = true
}

// Buat admin: kalau admin ganti harga / fee, panggil ini biar cache langsung ke-refresh
export function clearSettingsCache() {
  settingsCache = null
  settingsCacheWaktu = 0
}

export async function getSession() {
  const user = await getUser()
  if (!user) return null
  await ensureSchemaSekali()
  return {
    user: { id: String(user.id), name: user.username, email: user.username, admin: user.role === 'ADMIN' },
  }
}

export async function ensureWallet(userId: string) {
  await db.insert(nokosWallets).values({ userId }).onConflictDoNothing()
}

export async function settleExpiredOrders(userId: string, now = new Date()) {
  const settings = await ensureSettings()
  const otpConfig = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
  return db.transaction(async (tx) => {
    const expired = await tx.select().from(nokosOrders).where(and(eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active'), lt(nokosOrders.expiresAt, now)))
    let settled = 0
    for (const order of expired) {
      let otp = order.otp
      if (!otp && otpConfig.baseUrl && otpConfig.apiKey) {
        try {
          otp = await requestLatestOtp(otpConfig, { providerOrderId: order.providerOrderId, phoneNumber: order.phoneNumber, reference: order.id, allowResend: false })
        } catch {
          continue
        }
      }
      const [latestOrder] = await tx.select({ otp: nokosOrders.otp }).from(nokosOrders).where(and(eq(nokosOrders.id, order.id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active'))).limit(1)
      otp = otp || latestOrder?.otp || null
      const [closedOrder] = await tx.update(nokosOrders).set({ status: 'expired', ...(otp ? { otp } : {}) }).where(and(eq(nokosOrders.id, order.id), eq(nokosOrders.status, 'active'))).returning({ id: nokosOrders.id })
      if (!closedOrder) continue
      if (otp) {
        settled += 1
        continue
      }
      await tx.update(nokosWallets).set({ balance: sql`${nokosWallets.balance} + ${order.price}`, updatedAt: now }).where(eq(nokosWallets.userId, userId))
      await tx.insert(nokosTransactions).values({ id: makeId('trx'), userId, orderId: order.id, type: 'refund', amount: order.price, note: `Refund otomatis: OTP tidak muncul untuk ${order.phoneNumber}` })
      settled += 1
    }
    return settled
  })
}

export async function settleAllExpiredOrders(now = new Date()) {
  await ensureSchemaSekali()
  const users = await db.select({ userId: nokosOrders.userId }).from(nokosOrders).where(eq(nokosOrders.status, 'active')).groupBy(nokosOrders.userId)
  let settled = 0
  for (const { userId } of users) settled += await settleExpiredOrders(userId, now)
  return settled
}

export async function pruneClosedNokosOrders(now = new Date()) {
  await ensureSchemaSekali()
  const cutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)
  const deleted = await db.delete(nokosOrders).where(and(
    inArray(nokosOrders.status, ['expired', 'cancelled']),
    lt(nokosOrders.createdAt, cutoff),
  )).returning({ id: nokosOrders.id })
  return deleted.length
}

export async function ensureSettings() {
  // Kalau ada cache yang masih baru (<60 detik), kasih itu aja
  if (settingsCache && Date.now() - settingsCacheWaktu < SETTINGS_TTL) {
    return settingsCache
  }

  await ensureSchemaSekali()
  await db.insert(nokosSettings).values({ id: 'global' }).onConflictDoNothing()
  const [settings] = await db.select().from(nokosSettings).where(eq(nokosSettings.id, 'global')).limit(1)
  if (!settings) throw new Error('Pengaturan portal belum tersedia.')

  // Simpen buat 1700 orang berikutnya selama 60 detik
  settingsCache = settings
  settingsCacheWaktu = Date.now()
  return settings
}

export function errorMessage(error: unknown, fallback = 'Permintaan belum dapat diproses.') {
  return error instanceof Error ? error.message : fallback
}

export function makeId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`
}

import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosSettings, type OtpProviderConfig, type PaymentProviderConfig, type ProviderConfig } from '@/lib/nokos/schema'
import { ensureSettings, getSession } from '@/lib/nokos/server'
import { defaultProviderConfig, isSafeProviderUrl, isSmscodeProvider, openProviderConfig, publicProviderConfig, resolveOtpProviderConfig, safeProviderErrorMessage, sealProviderConfig, testSmscodeCatalog, testSmscodeConnection, validatePath } from '@/lib/nokos/provider'

export const dynamic = 'force-dynamic'
export const maxDuration = 90

function text(value: unknown, fallback: string, maxLength = 300) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : fallback
}

function safePath(value: unknown, fallback: string) {
  const path = text(value, fallback, 180)
  if (!validatePath(path)) throw new Error('Format endpoint harus berupa path relatif seperti /v1/otp/buy.')
  return path
}

export async function GET() {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  if (!session.user.admin) return NextResponse.json({ error: 'Akses admin diperlukan.' }, { status: 403 })
  try {
    const settings = await ensureSettings()
    const config = openProviderConfig(settings.providerConfig)
    return NextResponse.json({
      feePercent: settings.feePercent,
      otpExpiryMinutes: settings.otpExpiryMinutes,
      resendCooldownSeconds: settings.resendCooldownSeconds,
      providers: publicProviderConfig(config),
    })
  } catch {
    return NextResponse.json({ error: 'Pengaturan admin belum dapat dimuat.' }, { status: 503 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  if (!session.user.admin) return NextResponse.json({ error: 'Akses admin diperlukan.' }, { status: 403 })

  let apiKey = ''
  try {
    const settings = await ensureSettings()
    const savedConfig = openProviderConfig(settings.providerConfig).otp
    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    const supplied = body.otp && typeof body.otp === 'object' ? body.otp as Record<string, unknown> : {}
    const config: OtpProviderConfig = {
      ...savedConfig,
      name: text(supplied.name, savedConfig.name, 80),
      baseUrl: text(supplied.baseUrl, savedConfig.baseUrl, 500),
      apiKey: text(supplied.apiKey, savedConfig.apiKey, 2000) || savedConfig.apiKey,
      headerName: text(supplied.headerName, savedConfig.headerName || 'Authorization', 64),
      headerPrefix: text(supplied.headerPrefix, savedConfig.headerPrefix, 80),
    }
    const runtimeConfig = resolveOtpProviderConfig(config)
    apiKey = runtimeConfig.apiKey
    if (!runtimeConfig.baseUrl || !runtimeConfig.apiKey) return NextResponse.json({ error: 'Lengkapi konfigurasi provider terlebih dahulu.' }, { status: 400 })
    if (!isSafeProviderUrl(runtimeConfig.baseUrl)) return NextResponse.json({ error: 'Base URL harus HTTPS publik dan tidak boleh mengarah ke localhost/private network.' }, { status: 400 })
    if (!/^[A-Za-z0-9-]{1,64}$/.test(runtimeConfig.headerName)) return NextResponse.json({ error: 'Nama header autentikasi tidak valid.' }, { status: 400 })
    const [result, catalog] = await Promise.all([
      testSmscodeConnection(runtimeConfig),
      testSmscodeCatalog(runtimeConfig),
    ])
    const apiKeySource = process.env.YOUR_API_TOKEN?.trim() && isSmscodeProvider(runtimeConfig) ? 'environment' : 'settings'
    return NextResponse.json({ ok: true, ...result, catalog, apiKeySource })
  } catch (error) {
    const message = safeProviderErrorMessage(error, apiKey)
    console.error('[v0] OTP provider catalog test failed:', message)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

export async function PUT(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  if (!session.user.admin) return NextResponse.json({ error: 'Akses admin diperlukan.' }, { status: 403 })

  try {
    const body = await request.json() as Record<string, unknown>
    const feePercent = Number(body.feePercent)
    const otpExpiryMinutes = Number(body.otpExpiryMinutes)
    const resendCooldownSeconds = Number(body.resendCooldownSeconds)
    if (!Number.isInteger(feePercent) || feePercent < 0 || feePercent > 100) throw new Error('Fee harus berupa angka bulat 0–100%.')
    if (!Number.isInteger(otpExpiryMinutes) || otpExpiryMinutes < 5 || otpExpiryMinutes > 180) throw new Error('Masa aktif OTP harus 5–180 menit.')
    if (!Number.isInteger(resendCooldownSeconds) || resendCooldownSeconds < 0 || resendCooldownSeconds > 3600) throw new Error('Jeda permintaan OTP harus 0–3600 detik.')

    const existing = await ensureSettings()
    const previous = openProviderConfig(existing.providerConfig)
    const providers = body.providers && typeof body.providers === 'object' ? body.providers as Record<string, unknown> : {}
    const inputOtp = providers.otp && typeof providers.otp === 'object' ? providers.otp as Record<string, unknown> : {}
    const inputPayment = providers.payment && typeof providers.payment === 'object' ? providers.payment as Record<string, unknown> : {}

    const nextOtp: OtpProviderConfig = {
      name: text(inputOtp.name, previous.otp.name, 80),
      baseUrl: text(inputOtp.baseUrl, previous.otp.baseUrl, 500),
      apiKey: text(inputOtp.apiKey, previous.otp.apiKey, 2000) || previous.otp.apiKey,
      headerName: text(inputOtp.headerName, previous.otp.headerName || 'Authorization', 64),
      headerPrefix: text(inputOtp.headerPrefix, previous.otp.headerPrefix, 80),
      purchasePath: safePath(inputOtp.purchasePath, previous.otp.purchasePath || defaultProviderConfig.otp.purchasePath),
      resendPath: safePath(inputOtp.resendPath, previous.otp.resendPath || defaultProviderConfig.otp.resendPath),
      statusPath: safePath(inputOtp.statusPath, previous.otp.statusPath || defaultProviderConfig.otp.statusPath),
    }
    const nextPayment: PaymentProviderConfig = {
      name: text(inputPayment.name, previous.payment.name, 80),
      baseUrl: text(inputPayment.baseUrl, previous.payment.baseUrl, 500),
      apiKey: text(inputPayment.apiKey, previous.payment.apiKey, 2000) || previous.payment.apiKey,
      headerName: text(inputPayment.headerName, previous.payment.headerName || 'Authorization', 64),
      headerPrefix: text(inputPayment.headerPrefix, previous.payment.headerPrefix, 80),
      createPath: safePath(inputPayment.createPath, previous.payment.createPath || defaultProviderConfig.payment.createPath),
      statusPath: safePath(inputPayment.statusPath, previous.payment.statusPath || defaultProviderConfig.payment.statusPath),
    }

    if (nextOtp.baseUrl && !isSafeProviderUrl(nextOtp.baseUrl)) throw new Error('URL OTP harus HTTPS publik dan tidak boleh mengarah ke localhost/private network.')
    if (nextPayment.baseUrl && !isSafeProviderUrl(nextPayment.baseUrl)) throw new Error('URL pembayaran harus HTTPS publik dan tidak boleh mengarah ke localhost/private network.')
    if (nextOtp.headerName && !/^[A-Za-z0-9-]{1,64}$/.test(nextOtp.headerName)) throw new Error('Nama header OTP tidak valid.')
    if (nextPayment.headerName && !/^[A-Za-z0-9-]{1,64}$/.test(nextPayment.headerName)) throw new Error('Nama header pembayaran tidak valid.')
    const runtimeOtp = resolveOtpProviderConfig(nextOtp)
    if (runtimeOtp.baseUrl && !runtimeOtp.apiKey) throw new Error('API key OTP wajib diisi saat URL provider digunakan.')
    if (nextPayment.baseUrl && !nextPayment.apiKey) throw new Error('API key pembayaran wajib diisi saat URL gateway digunakan.')

    const config: ProviderConfig = { otp: nextOtp, payment: nextPayment }
    await db.update(nokosSettings).set({
      feePercent,
      otpExpiryMinutes,
      resendCooldownSeconds,
      providerConfig: sealProviderConfig(config),
      updatedAt: new Date(),
    }).where(eq(nokosSettings.id, 'global'))

    return NextResponse.json({ ok: true, providers: publicProviderConfig(config) })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Pengaturan belum dapat disimpan.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { and, eq, lt } from 'drizzle-orm'
import { db, ensureNokosSchema } from '@/lib/nokos/db'
import { nokosSettings, type OtpProviderConfig, type PaymentProviderConfig, type ProviderConfig } from '@/lib/nokos/schema'

type SealedConfig = { version: 1; iv: string; tag: string; ciphertext: string }
type ProviderGroup = OtpProviderConfig | PaymentProviderConfig

const emptyOtp: OtpProviderConfig = {
  name: '', baseUrl: '', apiKey: '', headerName: 'Authorization', headerPrefix: 'Bearer ',
  purchasePath: '/otp/buy', resendPath: '/otp/resend', statusPath: '/otp/status/{order_id}',
}
const emptyPayment: PaymentProviderConfig = {
  name: '', baseUrl: '', apiKey: '', headerName: 'Authorization', headerPrefix: 'Bearer ',
  createPath: '/payments/qr', statusPath: '/payments/{reference}',
}

export const defaultProviderConfig: ProviderConfig = { otp: emptyOtp, payment: emptyPayment }

function encryptionKey() {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret || secret.length < 32) throw new Error('A BETTER_AUTH_SECRET of at least 32 characters is required.')
  return createHash('sha256').update(secret, 'utf8').digest()
}

export function sealProviderConfig(config: ProviderConfig): SealedConfig {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(config), 'utf8'), cipher.final()])
  return { version: 1, iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), ciphertext: ciphertext.toString('base64url') }
}

export function openProviderConfig(value: unknown): ProviderConfig {
  if (!value || typeof value !== 'object' || !('ciphertext' in value)) return structuredClone(defaultProviderConfig)
  const sealed = value as SealedConfig
  if (sealed.version !== 1 || !sealed.iv || !sealed.tag || !sealed.ciphertext) throw new Error('Konfigurasi provider terenkripsi tidak valid.')
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(sealed.iv, 'base64url'))
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64url'))
    const plaintext = Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, 'base64url')), decipher.final()]).toString('utf8')
    const config = JSON.parse(plaintext) as ProviderConfig
    return {
      otp: { ...emptyOtp, ...config.otp },
      payment: { ...emptyPayment, ...config.payment },
    }
  } catch (error) {
    console.warn('[v0] Provider settings could not be decrypted; using empty configuration.', error)
    return structuredClone(defaultProviderConfig)
  }
}

const SMSCODE_DEFAULT_BASE_URL = 'https://api.smscode.gg/v1'

export function resolveOtpProviderConfig(config: OtpProviderConfig): OtpProviderConfig {
  const environmentApiKey = process.env.YOUR_API_TOKEN?.trim() ?? ''
  const targetsSmscode = !config.baseUrl || isSmscodeProvider(config)
  if (!environmentApiKey || !targetsSmscode) return config

  return {
    ...config,
    name: config.name || 'SMSCode',
    baseUrl: SMSCODE_DEFAULT_BASE_URL,
    apiKey: environmentApiKey,
  }
}

export function publicProviderConfig(config: ProviderConfig) {
  const runtimeOtp = resolveOtpProviderConfig(config.otp)
  const { apiKey: otpKey, ...otp } = runtimeOtp
  const { apiKey: paymentKey, ...payment } = config.payment
  const environmentKeyActive = Boolean(process.env.YOUR_API_TOKEN?.trim() && isSmscodeProvider(runtimeOtp))
  return {
    otp: {
      ...otp,
      apiKeySet: Boolean(otpKey),
      apiKeySource: environmentKeyActive ? 'environment' : otpKey ? 'settings' : 'none',
    },
    payment: { ...payment, apiKeySet: Boolean(paymentKey) },
  }
}

export function isSafeProviderUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return false
    const host = url.hostname.toLowerCase()
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
    if (isIP(host.replace(/^\[|\]$/g, ''))) return false
    if (/^(10\.|127\.|169\.254\.|192\.168\.|0\.)/.test(host)) return false
    const private172 = host.match(/^172\.(\d+)\./)
    if (private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31) return false
    return true
  } catch {
    return false
  }
}

export function validatePath(path: string) {
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('..') && !/[\\\s]/.test(path) && /^[A-Za-z0-9/_?=&{}.%+-]+$/.test(path)
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const row = value as Record<string, unknown>
  return row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data as Record<string, unknown> : row
}

function interpolate(path: string, identifier: string, key: 'order_id' | 'reference') {
  const encoded = encodeURIComponent(identifier)
  const replaced = path.replaceAll(`{${key}}`, encoded).replaceAll('{id}', encoded)
  if (replaced !== path) return replaced
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encoded}`
}

async function requestProvider<T>(config: ProviderGroup, path: string, method: 'GET' | 'POST', body?: Record<string, unknown>, idempotencyKey?: string, timeoutMs = 20_000): Promise<T> {
  const runtimeConfig = 'purchasePath' in config ? resolveOtpProviderConfig(config) : config
  const { baseUrl, apiKey } = runtimeConfig
  if (!baseUrl || !apiKey || !isSafeProviderUrl(baseUrl)) throw new Error('Provider belum dikonfigurasi atau URL provider tidak aman.')
  if (!validatePath(path)) throw new Error('Path API provider tidak valid.')
  const url = new URL(path.replace(/^\//, ''), `${baseUrl.replace(/\/+$/, '')}/`)
  const headers = new Headers({ Accept: 'application/json' })
  if (method === 'POST') headers.set('Content-Type', 'application/json')
  const headerName = runtimeConfig.headerName || 'Authorization'
  if (!/^[A-Za-z0-9-]{1,64}$/.test(headerName)) throw new Error('Nama header autentikasi tidak valid.')
  const prefix = runtimeConfig.headerPrefix || ''
  headers.set(headerName, `${prefix}${prefix && !/\s$/.test(prefix) ? ' ' : ''}${apiKey}`)
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey.slice(0, 128))
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const providerName = isSmscodeProvider(runtimeConfig) ? 'SMSCode' : runtimeConfig.name || 'Provider'
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error(`Waktu tunggu ${providerName} habis pada endpoint ${url.pathname} setelah ${Math.ceil(timeoutMs / 1000)} detik.`)
    }
    throw new Error(`Tidak dapat menghubungi ${providerName} pada endpoint ${url.pathname}.`)
  }
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok || payload.success === false) {
    const errorBody = payload.error && typeof payload.error === 'object' ? payload.error as Record<string, unknown> : {}
    const rawMessage = typeof errorBody.message === 'string' ? errorBody.message.slice(0, 240) : `request gagal (HTTP ${response.status})`
    const message = safeProviderErrorMessage(rawMessage, apiKey)
    const code = typeof errorBody.code === 'string' ? ` ${errorBody.code}` : ''
    const requestId = response.headers.get('x-request-id')
    const providerName = isSmscodeProvider(runtimeConfig) ? 'SMSCode' : runtimeConfig.name || 'Provider'
    throw new Error(`${providerName}${code}: ${message}${requestId ? ` · ID ${requestId}` : ''}`)
  }
  return payload as T
}

function textFrom(payload: unknown, keys: string[]) {
  const value = record(payload)
  for (const key of keys) {
    const candidate = value[key]
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate)
  }
  return ''
}

const SMSCODE_SERVICE_ALIASES: Record<string, string[]> = {
  whatsapp: ['wa', 'whatsapp'], telegram: ['tg', 'telegram'], google: ['google', 'gmail'],
  tiktok: ['tiktok', 'tt'], instagram: ['instagram', 'ig'], gojek: ['gojek'], grab: ['grab'],
  facebook: ['facebook', 'fb'], shopee: ['shopee'], tokopedia: ['tokopedia'], discord: ['discord'],
}

function smsCodePath(config: OtpProviderConfig, endpoint: string) {
  const runtimeConfig = resolveOtpProviderConfig(config)
  if (!runtimeConfig.baseUrl) throw new Error('Base URL SMSCode belum dikonfigurasi.')
  const basePath = new URL(runtimeConfig.baseUrl).pathname.replace(/\/+$/, '')
  if (/\/v2$/.test(basePath)) throw new Error('Integrasi SMSCode ini menggunakan API v1. Gunakan Base URL https://api.smscode.gg/v1.')
  const versionPrefix = /\/v1$/.test(basePath) ? '' : '/v1'
  return `${versionPrefix}/${endpoint}`
}

export function isSmscodeProvider(config: Pick<OtpProviderConfig, 'baseUrl'>) {
  try {
    return new URL(config.baseUrl).hostname.toLowerCase() === 'api.smscode.gg'
  } catch {
    return false
  }
}

function smsCodeData(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  const row = payload as Record<string, unknown>
  return row.data ?? payload
}

function smsCodeRows(payload: unknown): Record<string, unknown>[] {
  const value = smsCodeData(payload)
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item)) : []
}

export type SmscodeCountry = { id: string; code: string; name: string; dial: string; providerId: number }
export type SmscodeService = { id: string; name: string; providerId: number }
export type SmscodeProduct = { id: string; name: string; price: number; available: number }

type CatalogCacheEntry<T> = { expiresAt: number; value: T; stale?: boolean }
type PersistedCatalogSnapshot<T> = { savedAt: number; lastAttemptAt: number; value: T }

const catalogCache = new Map<string, CatalogCacheEntry<unknown>>()
const catalogLoads = new Map<string, Promise<unknown>>()
const COUNTRIES_CACHE_ROW_ID = 'smscode_catalog_cache:countries'
const servicesCacheRowId = (countryId: number) => `smscode_catalog_cache:services:${countryId}`
const productsCacheRowId = (countryId: number, platformId: string | number) => `smscode_catalog_cache:products:${countryId}:${platformId}`
const COUNTRIES_REFRESH_AFTER_MS = 60_000
const SERVICES_REFRESH_AFTER_MS = 60_000
const PRODUCTS_REFRESH_AFTER_MS = 2 * 60_000
const PRODUCTS_STALE_RETRY_MS = 60_000
const PRODUCTS_FORCE_RETRY_MS = 10_000
const STALE_CATALOG_RETRY_MS = 60_000

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isSmscodeCountryArray(value: unknown): value is SmscodeCountry[] {
  return Array.isArray(value) && value.every((item) => isPlainRecord(item) &&
    typeof item.id === 'string' && typeof item.code === 'string' && typeof item.name === 'string' &&
    typeof item.dial === 'string' && typeof item.providerId === 'number' && Number.isSafeInteger(item.providerId))
}

function isSmscodeServiceArray(value: unknown): value is SmscodeService[] {
  return Array.isArray(value) && value.every((item) => isPlainRecord(item) &&
    typeof item.id === 'string' && typeof item.name === 'string' &&
    typeof item.providerId === 'number' && Number.isSafeInteger(item.providerId))
}

function isSmscodeProductArray(value: unknown): value is SmscodeProduct[] {
  return Array.isArray(value) && value.every((item) => isPlainRecord(item) &&
    typeof item.id === 'string' && typeof item.name === 'string' &&
    typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0 &&
    typeof item.available === 'number' && Number.isFinite(item.available) && item.available >= 0)
}

function catalogFingerprint(config: OtpProviderConfig) {
  return createHash('sha256').update(config.baseUrl).update('\\0').update(config.apiKey).digest('hex')
}

async function readPersistentCatalog<T>(config: OtpProviderConfig, rowId: string, isValid: (value: unknown) => value is T): Promise<PersistedCatalogSnapshot<T> | null> {
  try {
    await ensureNokosSchema()
    const [row] = await db.select({ providerConfig: nokosSettings.providerConfig, updatedAt: nokosSettings.updatedAt })
      .from(nokosSettings)
      .where(eq(nokosSettings.id, rowId))
      .limit(1)
    const snapshot = row?.providerConfig
    if (!isPlainRecord(snapshot) || snapshot.version !== 1 || snapshot.fingerprint !== catalogFingerprint(config) ||
      typeof snapshot.savedAt !== 'number' || !Number.isFinite(snapshot.savedAt) || !isValid(snapshot.value) || !row) return null
    return { savedAt: snapshot.savedAt, lastAttemptAt: row.updatedAt.getTime(), value: snapshot.value }
  } catch {
    return null
  }
}

async function claimPersistentCatalogRefresh(rowId: string, retryMs = STALE_CATALOG_RETRY_MS) {
  try {
    const cutoff = new Date(Date.now() - retryMs)
    const [claimed] = await db.update(nokosSettings).set({ updatedAt: new Date() })
      .where(and(eq(nokosSettings.id, rowId), lt(nokosSettings.updatedAt, cutoff)))
      .returning({ id: nokosSettings.id })
    return Boolean(claimed)
  } catch {
    return true
  }
}

async function writePersistentCatalog<T>(config: OtpProviderConfig, rowId: string, value: T) {
  try {
    await ensureNokosSchema()
    const snapshot = { version: 1, fingerprint: catalogFingerprint(config), savedAt: Date.now(), value }
    await db.insert(nokosSettings).values({ id: rowId, providerConfig: snapshot }).onConflictDoUpdate({
      target: nokosSettings.id,
      set: { providerConfig: snapshot, updatedAt: new Date() },
    })
  } catch {
    // Catalog responses should remain available if optional cache persistence is temporarily unavailable.
  }
}

async function cachedCatalog<T>(key: string, ttlMs: number, load: () => Promise<T>, allowStaleOnError = false, forceReload = false): Promise<T> {
  const cached = catalogCache.get(key)
  if (!forceReload && cached && cached.expiresAt > Date.now() && (!cached.stale || allowStaleOnError)) return cached.value as T
  const pendingKey = `${key}:${allowStaleOnError ? 'stale-allowed' : 'fresh-only'}`
  const pending = catalogLoads.get(pendingKey)
  if (pending) return pending as Promise<T>

  const request = load().then((value) => {
    catalogCache.set(key, { expiresAt: Date.now() + ttlMs, value })
    return value
  }).catch((error) => {
    const fallback = catalogCache.get(key) ?? cached
    if (!allowStaleOnError || !fallback) throw error
    catalogCache.set(key, { expiresAt: Date.now() + STALE_CATALOG_RETRY_MS, value: fallback.value, stale: true })
    return fallback.value as T
  }).finally(() => {
    catalogLoads.delete(pendingKey)
  })
  catalogLoads.set(pendingKey, request)
  return request
}

function catalogKey(config: OtpProviderConfig, key: string) {
  return `${config.baseUrl}:${config.apiKey}:${key}`
}

async function getSmscodeCountriesUncached(config: OtpProviderConfig): Promise<SmscodeCountry[]> {
  const payload = await requestProvider<unknown>(config, smsCodePath(config, 'catalog/countries'), 'GET', undefined, undefined, 30_000)
  return smsCodeRows(payload).filter((item) => item.active !== false).flatMap((item) => {
    const code = typeof item.code === 'string' ? item.code.trim().toUpperCase() : ''
    const providerId = smsCodeNumber(item.id)
    if (!/^[A-Z]{2,3}$/.test(code) || providerId === null) return []
    return [{ id: code.toLowerCase(), code, name: typeof item.name === 'string' ? item.name : code, dial: typeof item.dial_code === 'string' ? item.dial_code.replace(/\D/g, '') : '', providerId }]
  }).sort((a, b) => a.name.localeCompare(b.name))
}

export async function getSmscodeCountries(config: OtpProviderConfig): Promise<SmscodeCountry[]> {
  const key = catalogKey(config, 'countries')
  return cachedCatalog(key, 60_000, async () => {
    const persisted = await readPersistentCatalog(config, COUNTRIES_CACHE_ROW_ID, isSmscodeCountryArray)
    if (persisted?.value.length) {
      if (Date.now() - persisted.savedAt < COUNTRIES_REFRESH_AFTER_MS) return persisted.value
      catalogCache.set(key, { expiresAt: 0, value: persisted.value, stale: true })
      if (Date.now() - persisted.lastAttemptAt < STALE_CATALOG_RETRY_MS || !await claimPersistentCatalogRefresh(COUNTRIES_CACHE_ROW_ID)) return persisted.value
    }

    const countries = await getSmscodeCountriesUncached(config)
    if (!countries.length && persisted?.value.length) throw new Error('Provider mengembalikan katalog negara kosong.')
    if (countries.length) await writePersistentCatalog(config, COUNTRIES_CACHE_ROW_ID, countries)
    return countries
  }, true)
}

function normalizeSmscodeServices(payload: unknown): SmscodeService[] {
  return smsCodeRows(payload).filter((item) => item.active !== false).flatMap((item) => {
    const codeValue = [item.code, item.service_code, item.slug, item.service].find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    const nameValue = [item.name, item.service_name, item.title, item.platform_name].find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    const providerId = smsCodeNumber(item.id ?? item.platform_id)
    if ((!codeValue && !nameValue) || providerId === null) return []
    return [{ id: String(providerId), name: (nameValue ?? codeValue ?? String(providerId)).trim(), providerId }]
  }).sort((a, b) => a.name.localeCompare(b.name))
}

async function getSmscodeServicesUncached(config: OtpProviderConfig, countryCode: string, knownCountry?: SmscodeCountry): Promise<SmscodeService[]> {
  const country = knownCountry ?? (await getSmscodeCountries(config)).find((item) => item.code === countryCode.toUpperCase())
  if (!country) throw new Error(`Negara ${countryCode} tidak tersedia di katalog SMSCode.`)
  const payload = await requestProvider<unknown>(config, smsCodePath(config, `catalog/services?country_id=${country.providerId}`), 'GET', undefined, undefined, 30_000)
  return normalizeSmscodeServices(payload)
}

export async function getSmscodeServices(config: OtpProviderConfig, countryCode: string, knownCountry?: SmscodeCountry): Promise<SmscodeService[]> {
  const country = knownCountry ?? (await getSmscodeCountries(config)).find((item) => item.code === countryCode.toUpperCase())
  if (!country) throw new Error(`Negara ${countryCode} tidak tersedia di katalog SMSCode.`)
  const key = catalogKey(config, `services:${country.providerId}`)
  const rowId = servicesCacheRowId(country.providerId)
  return cachedCatalog(key, 60_000, async () => {
    const persisted = await readPersistentCatalog(config, rowId, isSmscodeServiceArray)
    if (persisted?.value.length) {
      if (Date.now() - persisted.savedAt < SERVICES_REFRESH_AFTER_MS) return persisted.value
      catalogCache.set(key, { expiresAt: 0, value: persisted.value, stale: true })
      if (Date.now() - persisted.lastAttemptAt < STALE_CATALOG_RETRY_MS || !await claimPersistentCatalogRefresh(rowId)) return persisted.value
    }

    const services = await getSmscodeServicesUncached(config, countryCode, country)
    if (!services.length && persisted?.value.length) throw new Error('Provider mengembalikan daftar layanan kosong.')
    if (services.length) await writePersistentCatalog(config, rowId, services)
    return services
  }, true)
}

async function getSmscodeProductsUncached(config: OtpProviderConfig, countryCode: string, serviceId: string, known?: { country: SmscodeCountry; service: SmscodeService }): Promise<SmscodeProduct[]> {
  const country = known?.country ?? (await getSmscodeCountries(config)).find((item) => item.code === countryCode.toUpperCase())
  if (!country) throw new Error(`Negara ${countryCode} tidak tersedia di katalog SMSCode.`)
  let platformId = known?.service.providerId
  if (platformId === undefined) {
    const servicesPayload = await requestProvider<unknown>(config, smsCodePath(config, `catalog/services?country_id=${country.providerId}`), 'GET')
    const requestedProviderId = smsCodeNumber(serviceId)
    const aliases = SMSCODE_SERVICE_ALIASES[serviceId.toLowerCase()] ?? [serviceId]
    const service = smsCodeRows(servicesPayload).find((item) => {
      if (item.active === false) return false
      if (requestedProviderId !== null) return smsCodeNumber(item.id ?? item.platform_id) === requestedProviderId
      return aliases.some((alias) => {
        const normalized = normalizeCatalogName(alias)
        return normalized === normalizeCatalogName(item.code) || normalized === normalizeCatalogName(item.name)
      })
    })
    platformId = service ? smsCodeNumber(service.id ?? service.platform_id) ?? undefined : undefined
  }
  if (platformId === undefined) return []
  const payload = await requestProvider<unknown>(config, smsCodePath(config, `catalog/products?country_id=${country.providerId}&platform_id=${platformId}&sort=price_asc&limit=100&page=1`), 'GET', undefined, undefined, 30_000)
  return smsCodeRows(payload).filter((item) => item.active !== false).flatMap((item) => {
    const id = smsCodeNumber(item.id)
    const price = smsCodeNumber(item.price)
    const available = smsCodeNumber(item.available)
    if (!id || price === null || price <= 0 || available === null) return []
    const name = [item.operator_name, item.name].find((value): value is string => typeof value === 'string' && Boolean(value.trim()))?.trim() ?? 'Stok tersedia'
    return [{ id: String(id), name, price, available }]
  }).sort((a, b) => a.price - b.price || a.name.localeCompare(b.name))
}

export async function getSmscodeProducts(
  config: OtpProviderConfig,
  countryCode: string,
  serviceId: string,
  known?: { country: SmscodeCountry; service: SmscodeService },
  options: { allowStaleOnError?: boolean; forceRefresh?: boolean } = {},
): Promise<SmscodeProduct[]> {
  const { allowStaleOnError = true, forceRefresh = false } = options
  const country = known?.country ?? (await getSmscodeCountries(config)).find((item) => item.code === countryCode.toUpperCase())
  if (!country) throw new Error(`Negara ${countryCode} tidak tersedia di katalog SMSCode.`)
  const platformId = known?.service.providerId ?? serviceId
  const key = catalogKey(config, `products:${country.providerId}:${platformId}`)
  const rowId = productsCacheRowId(country.providerId, platformId)
  return cachedCatalog(key, 60_000, async () => {
    const persisted = await readPersistentCatalog(config, rowId, isSmscodeProductArray)
    if (persisted) {
      catalogCache.set(key, { expiresAt: 0, value: persisted.value, stale: true })
      const refreshCooldownMs = forceRefresh ? PRODUCTS_FORCE_RETRY_MS : PRODUCTS_STALE_RETRY_MS
      const refreshStillFresh = Date.now() - persisted.savedAt < PRODUCTS_REFRESH_AFTER_MS
      const refreshWasAttemptedRecently = Date.now() - persisted.lastAttemptAt < refreshCooldownMs
      if ((!forceRefresh && refreshStillFresh) || refreshWasAttemptedRecently || !await claimPersistentCatalogRefresh(rowId, refreshCooldownMs)) return persisted.value
    }

    const products = await getSmscodeProductsUncached(config, country.code, serviceId, known)
    await writePersistentCatalog(config, rowId, products)
    return products
  }, allowStaleOnError, forceRefresh)
}

function smsCodeNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.round(value)
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Math.round(Number(value))
  if (value && typeof value === 'object' && 'canonical_amount' in value) return smsCodeNumber((value as Record<string, unknown>).canonical_amount)
  return null
}

function normalizeCatalogName(value: unknown) {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : ''
}

async function getPurchaseCatalogSnapshot<T>(config: OtpProviderConfig, key: string, rowId: string, catalogName: string, isValid: (value: unknown) => value is T): Promise<T> {
  const cached = catalogCache.get(key)
  if (cached && cached.expiresAt > Date.now() && isValid(cached.value)) return cached.value

  const persisted = await readPersistentCatalog(config, rowId, isValid)
  if (!persisted) throw new Error(`SMSCode: Snapshot katalog ${catalogName} belum tersimpan. Muat ulang katalog lalu coba lagi.`)

  catalogCache.set(key, {
    expiresAt: Date.now() + 60_000,
    value: persisted.value,
    stale: Date.now() - persisted.savedAt >= PRODUCTS_REFRESH_AFTER_MS,
  })
  return persisted.value
}

export async function resolveSmscodeOffer(config: OtpProviderConfig, input: {
  countryCode: string; serviceId: string; feePercent: number; providerProductId?: string
}) {
  if (!isSmscodeProvider(config)) throw new Error('Base URL harus menggunakan API SMSCode: https://api.smscode.gg/v1.')
  const countries = await getPurchaseCatalogSnapshot(config, catalogKey(config, 'countries'), COUNTRIES_CACHE_ROW_ID, 'negara', isSmscodeCountryArray)
  const country = countries.find((item) => item.code === input.countryCode.toUpperCase())
  if (!country) throw new Error(`Negara ${input.countryCode} tidak tersedia di katalog SMSCode.`)

  const servicesKey = catalogKey(config, `services:${country.providerId}`)
  const services = await getPurchaseCatalogSnapshot(config, servicesKey, servicesCacheRowId(country.providerId), 'layanan', isSmscodeServiceArray)
  const requestedProviderId = smsCodeNumber(input.serviceId)
  const aliases = SMSCODE_SERVICE_ALIASES[input.serviceId.toLowerCase()] ?? [input.serviceId]
  const service = requestedProviderId !== null
    ? services.find((item) => item.providerId === requestedProviderId)
    : services.find((item) => {
      const code = normalizeCatalogName(item.id)
      const name = normalizeCatalogName(item.name)
      return aliases.some((alias) => {
        const normalized = normalizeCatalogName(alias)
        return code === normalized || name === normalized || (normalized.length > 3 && name.includes(normalized))
      })
    })
  if (!service) throw new Error(`Layanan ${input.serviceId} tidak tersedia untuk ${input.countryCode} di SMSCode.`)

  const productsKey = catalogKey(config, `products:${country.providerId}:${service.providerId}`)
  const products = await getPurchaseCatalogSnapshot(config, productsKey, productsCacheRowId(country.providerId, service.providerId), 'harga', isSmscodeProductArray)
  const selected = input.providerProductId
    ? products.find((item) => item.id === input.providerProductId && item.available > 0)
    : products.find((item) => item.available > 0)
  if (!selected) throw new Error(input.providerProductId
    ? 'Tier harga yang dipilih sudah tidak tersedia. Muat ulang katalog dan pilih harga lain.'
    : `Stok ${service.name} untuk ${country.name} sedang kosong di SMSCode.`)

  return {
    providerProductId: selected.id,
    supplierCost: selected.price,
    salePrice: Math.ceil(selected.price * (100 + input.feePercent) / 100),
    countryName: country.name,
    serviceName: service.name,
    productName: selected.name,
  }
}

export async function testSmscodeConnection(config: OtpProviderConfig) {
  const runtimeConfig = resolveOtpProviderConfig(config)
  if (!isSmscodeProvider(runtimeConfig)) throw new Error('Gunakan Base URL https://api.smscode.gg/v1 untuk mengetes SMSCode.')
  const payload = await requestProvider<unknown>(runtimeConfig, smsCodePath(runtimeConfig, 'balance'), 'GET')
  const balance = record(smsCodeData(payload))
  const amount = smsCodeNumber(balance.balance)
  if (amount === null) throw new Error('SMSCode merespons, tetapi format saldo tidak dikenali.')
  return { balance: amount, currency: typeof balance.currency === 'string' ? balance.currency : 'IDR' }
}

export function safeProviderErrorMessage(error: unknown, apiKey = '') {
  const message = error instanceof Error ? error.message : 'Provider mengembalikan kesalahan yang tidak diketahui.'
  return apiKey ? message.split(apiKey).join('[redacted]') : message
}

export async function testSmscodeCatalog(config: OtpProviderConfig) {
  const runtimeConfig = resolveOtpProviderConfig(config)
  if (!isSmscodeProvider(runtimeConfig)) throw new Error('Gunakan Base URL https://api.smscode.gg/v1 untuk mengetes katalog SMSCode.')

  const countries = await getSmscodeCountries(runtimeConfig)
  const country = countries.find((item) => item.code === 'ID') ?? countries[0]
  if (!country) return { countryCount: 0, countryName: null, serviceCount: 0, serviceName: null, productCount: null }

  const services = await getSmscodeServices(runtimeConfig, country.code, country)
  const service = services.find((item) => item.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'whatsapp') ?? services[0]
  if (!service) return { countryCount: countries.length, countryName: country.name, serviceCount: 0, serviceName: null, productCount: null }

  const products = await getSmscodeProducts(runtimeConfig, country.code, service.id, { country, service })
  return {
    countryCount: countries.length,
    countryName: country.name,
    serviceCount: services.length,
    serviceName: service.name,
    productCount: products.filter((product) => product.available > 0).length,
  }
}

export async function allocateOtpNumber(config: OtpProviderConfig, input: {
  reference: string; countryCode: string; serviceId: string; expiryMinutes: number; providerProductId?: string; expectedCost?: number
}) {
  if (isSmscodeProvider(config)) {
    if (!input.providerProductId || !/^\d+$/.test(input.providerProductId)) throw new Error('Produk SMSCode belum dipilih dari katalog.')
    if (input.expectedCost === undefined || !Number.isInteger(input.expectedCost) || input.expectedCost < 0) throw new Error('Batas harga SMSCode tidak valid.')
    const payload = await requestProvider<unknown>(config, smsCodePath(config, 'orders/create'), 'POST', {
      product_id: Number(input.providerProductId), quantity: 1,
    }, input.reference, 60_000)
    const result = smsCodeData(payload)
    const resultRecord = result && typeof result === 'object' && !Array.isArray(result) ? result as Record<string, unknown> : {}
    const order = Array.isArray(resultRecord.orders) ? resultRecord.orders[0] : result
    const providerOrderId = textFrom(order, ['id', 'order_id'])
    const phoneNumber = textFrom(order, ['phone_number', 'number'])
    if (!providerOrderId || !phoneNumber) throw new Error('Respons SMSCode tidak memuat ID pesanan dan nomor telepon.')
    const cost = smsCodeNumber(record(order).amount) ?? input.expectedCost ?? null
    const otp = textFrom(order, ['otp_code', 'otp', 'code']) || null
    const expiresAt = textFrom(order, ['expires_at']) || null
    return { providerOrderId, phoneNumber, cost, otp, expiresAt }
  }

  const payload = await requestProvider<unknown>(config, config.purchasePath, 'POST', {
    reference: input.reference,
    country_code: input.countryCode,
    service_id: input.serviceId,
    expires_in_minutes: input.expiryMinutes,
  }, input.reference, 60_000)
  const order = record(payload)
  const providerOrderId = textFrom(order, ['order_id', 'activation_id', 'id', 'reference'])
  const phoneNumber = textFrom(order, ['phone_number', 'number', 'phone'])
  if (!providerOrderId || !phoneNumber) throw new Error('Respons provider OTP harus memuat order_id dan phone_number.')
  const costRaw = order.cost ?? order.price
  const cost = typeof costRaw === 'number' && Number.isFinite(costRaw) && costRaw >= 0 ? Math.round(costRaw) : null
  const otp = textFrom(order, ['otp', 'code']) || null
  return { providerOrderId, phoneNumber, cost, otp, expiresAt: textFrom(order, ['expires_at']) || null }
}

function findOtp(payload: unknown): string | null {
  if (Array.isArray(payload)) {
    for (let index = payload.length - 1; index >= 0; index -= 1) {
      const otp = findOtp(payload[index])
      if (otp) return otp
    }
    return null
  }

  if (!payload || typeof payload !== 'object') return null
  const value = record(payload)
  for (const key of ['otp_code', 'otp', 'code', 'sms', 'message', 'text']) {
    const candidate = value[key]
    if (typeof candidate === 'number') return String(candidate)
    if (typeof candidate === 'string') {
      const direct = candidate.trim()
      if (/^\d{4,8}$/.test(direct)) return direct
      const match = direct.match(/\b\d{4,8}\b/)
      if (match) return match[0]
    }
  }

  for (const [key, child] of Object.entries(value)) {
    if (['message', 'text'].includes(key)) continue
    const otp = findOtp(child)
    if (otp) return otp
  }
  return null
}

export async function cancelOtpNumber(config: OtpProviderConfig, input: { providerOrderId: string; reference: string }) {
  if (isSmscodeProvider(config)) {
    if (!/^\d+$/.test(input.providerOrderId)) throw new Error('ID pesanan SMSCode tidak valid.')
    await requestProvider<unknown>(config, smsCodePath(config, 'orders/cancel'), 'POST', { id: Number(input.providerOrderId) }, input.reference)
    return
  }
  await requestProvider<unknown>(config, config.cancelPath || '/otp/cancel', 'POST', {
    order_id: input.providerOrderId,
    reference: input.reference,
  }, input.reference)
}

export async function requestLatestOtp(config: OtpProviderConfig, input: { providerOrderId: string; phoneNumber: string; reference: string; allowResend?: boolean; previousOtp?: string | null; pollOnly?: boolean }) {
  if (isSmscodeProvider(config)) {
    if (!/^\d+$/.test(input.providerOrderId)) throw new Error('ID pesanan SMSCode tidak valid.')
    const orderPath = smsCodePath(config, `orders/${encodeURIComponent(input.providerOrderId)}`)
    const current = await requestProvider<unknown>(config, orderPath, 'GET', undefined, undefined, input.pollOnly ? 5_000 : 15_000)
    const currentOtp = findOtp(current)
    let otp = currentOtp && currentOtp !== input.previousOtp ? currentOtp : null
    if (input.allowResend !== false) {
      let resendResponse: unknown
      try {
        resendResponse = await requestProvider<unknown>(config, smsCodePath(config, 'orders/resend'), 'POST', { id: Number(input.providerOrderId) })
      } catch (firstError) {
        try {
          resendResponse = await requestProvider<unknown>(config, smsCodePath(config, 'orders/resend'), 'POST', { order_id: input.providerOrderId })
        } catch {
          try {
            resendResponse = await requestProvider<unknown>(config, smsCodePath(config, `orders/${encodeURIComponent(input.providerOrderId)}/resend`), 'POST', {})
          } catch {
            throw firstError
          }
        }
      }
      const resendOtp = findOtp(resendResponse)
      otp = resendOtp && resendOtp !== input.previousOtp ? resendOtp : null
    }
    return otp
  }

  if (input.allowResend === false) {
    const statusPath = interpolate(config.statusPath, input.providerOrderId, 'order_id')
    const status = await requestProvider<unknown>(config, statusPath, 'GET')
    return findOtp(status)
  }

  let resend: unknown = null
  let resendError: unknown
  try {
    resend = await requestProvider<unknown>(config, config.resendPath, 'POST', {
      order_id: input.providerOrderId,
      reference: input.reference,
      phone_number: input.phoneNumber,
    })
  } catch (error) {
    resendError = error
  }
  let otp = findOtp(resend)
  if (!otp) {
    const statusPath = interpolate(config.statusPath, input.providerOrderId, 'order_id')
    const status = await requestProvider<unknown>(config, statusPath, 'GET')
    otp = findOtp(status)
  }
  if (!otp && resendError) throw resendError
  return otp
}

export async function createQrPayment(config: PaymentProviderConfig, input: { reference: string; amount: number }) {
  const payload = await requestProvider<unknown>(config, config.createPath, 'POST', {
    reference: input.reference,
    amount: input.amount,
    currency: 'IDR',
    description: 'Deposit NOKOS ESAASETIA',
  }, input.reference)
  const payment = record(payload)
  const reference = textFrom(payment, ['reference', 'payment_id', 'id']) || input.reference
  const qrPayload = textFrom(payment, ['qr_payload', 'qr_string', 'qr_content', 'qr']) || null
  const qrImageCandidate = textFrom(payment, ['qr_image_url', 'qr_url', 'image_url'])
  const paymentCandidate = textFrom(payment, ['payment_url', 'checkout_url', 'url'])
  const qrImageUrl = qrImageCandidate && isSafeProviderUrl(qrImageCandidate) ? qrImageCandidate : null
  const paymentUrl = paymentCandidate && isSafeProviderUrl(paymentCandidate) ? paymentCandidate : null
  if (!qrPayload && !qrImageUrl && !paymentUrl) throw new Error('Respons gateway harus memuat qr_payload, qr_image_url HTTPS, atau payment_url HTTPS.')
  const expiryValue = textFrom(payment, ['expires_at', 'expiry', 'expiration_time'])
  const expiresAt = expiryValue ? new Date(expiryValue) : new Date(Date.now() + 15 * 60_000)
  return { reference, qrPayload, qrImageUrl, paymentUrl, expiresAt: Number.isNaN(expiresAt.getTime()) ? new Date(Date.now() + 15 * 60_000) : expiresAt }
}

export async function checkQrPayment(config: PaymentProviderConfig, reference: string) {
  const path = interpolate(config.statusPath, reference, 'reference')
  const payload = await requestProvider<unknown>(config, path, 'GET')
  const status = textFrom(record(payload), ['status', 'payment_status', 'state']).toLowerCase()
  return status
}

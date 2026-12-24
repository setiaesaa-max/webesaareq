import 'server-only'

export type CheckerResult = { email: string; status: string }

const CHECKER_URL = 'https://gmailchecker.my.id/api/v1/check'
// Paket kecil + sedikit paralel agar tidak timeout dan tidak kena limit 429
const BATCH_SIZE = 150
const PARALLEL_BATCHES = 2
const REQUEST_TIMEOUT_MS = 120_000
const MAX_429_RETRY = 2

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function normalizeCheckerStatus(status: string) {
  const normalized = status.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (normalized.includes('error') || normalized.includes('gagal_dicek')) return 'failed'
  return normalized
}

function authorizationHeader() {
  const configured = process.env.CURL_AUTH_HEADER_3?.trim() || process.env.CURL_AUTH_HEADER?.trim() || process.env.GMAILCHECKER_API_KEY?.trim() || ''
  if (!configured) throw new Error('API key checker belum diatur (GMAILCHECKER_API_KEY).')
  return configured.toLowerCase().startsWith('bearer ') ? configured : `Bearer ${configured}`
}

async function checkBatch(emails: string[], authorization: string): Promise<CheckerResult[]> {
  let response: Response | undefined
  for (let attempt = 0; attempt <= MAX_429_RETRY; attempt++) {
    response = await fetch(CHECKER_URL, {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails }),
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (response.status !== 429 || attempt === MAX_429_RETRY) break
    // Kena limit: tunggu sesuai Retry-After (maks 30 detik), lalu coba lagi
    const retryAfter = Number(response.headers.get('retry-after'))
    await response.body?.cancel()
    await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000 * (attempt + 1), 30_000))
  }
  const text = await response!.text()
  if (!response!.ok) throw new Error(`Server checker merespons ${response!.status}${response!.status === 429 ? ' (terlalu banyak permintaan)' : ''}`)

  const requested = new Set(emails)
  const seen = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    try {
      const event = JSON.parse(line) as { email?: string; gmail?: string; status?: string; result?: string }
      const email = (event.email ?? event.gmail ?? '').trim().toLowerCase()
      const status = normalizeCheckerStatus(event.status ?? event.result ?? '')
      if (email && status && requested.has(email)) seen.set(email, status)
    } catch {
      // Stream may contain non-JSON progress lines.
    }
  }
  return emails.map((email) => ({ email, status: seen.get(email) ?? 'failed' }))
}

export async function callChecker(emails: string[]): Promise<CheckerResult[]> {
  const authorization = authorizationHeader()
  const batches: string[][] = []
  for (let i = 0; i < emails.length; i += BATCH_SIZE) batches.push(emails.slice(i, i + BATCH_SIZE))

  const results: CheckerResult[] = []
  const failures: unknown[] = []
  for (let i = 0; i < batches.length; i += PARALLEL_BATCHES) {
    if (i > 0) await sleep(1500) // jeda antar gelombang agar tidak membanjiri server checker
    const group = batches.slice(i, i + PARALLEL_BATCHES)
    const settled = await Promise.allSettled(group.map((batch) => checkBatch(batch, authorization)))
    settled.forEach((res, idx) => {
      if (res.status === 'fulfilled') results.push(...res.value)
      else {
        failures.push(res.reason)
        // Paket gagal saja yang ditandai error; hasil paket lain tetap disimpan
        results.push(...group[idx].map((email) => ({ email, status: 'system_error' })))
      }
    })
  }
  // Semua paket gagal = server checker bermasalah, lempar error agar tercatat di batch
  if (failures.length && failures.length === batches.length) {
    throw failures[0] instanceof Error ? failures[0] : new Error('Gagal menghubungi server checker')
  }
  return results
}

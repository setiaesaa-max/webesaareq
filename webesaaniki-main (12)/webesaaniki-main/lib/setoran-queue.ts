import 'server-only'
import { ensureSetoranSchema, exec, getRate, isSetoranCheckerAktif, one, query, tx } from './db'
import { callChecker } from './gmail-checker'

// Satu worker saja yang boleh memproses antrean. Batch PROCESSING dianggap macet kalau
// penanda hidup (started_at) tidak diperbarui selama waktu ini. Harus > waktu terburuk satu paket checker.
const STALE_MINUTES = 8
// Jumlah Gmail per paket yang dikirim ke checker. Hasil disimpan ke setoran SETIAP paket selesai.
const CHUNK_SIZE = 300
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type BatchItemSummary = {
  gmail: string
  checker_status: string | null
  outcome: 'PENDING' | 'ACCEPTED' | 'RETRYABLE' | 'REJECTED'
}

export type LastCheckBatch = {
  id: number
  total_count: number
  checked_count: number
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  created_at: string
  queue_position: number
  items: BatchItemSummary[]
}

const normalizeCheckerStatus = (status: string) => status.trim().toLowerCase().replace(/[^a-z]/g, '')
const isCaptchaStatus = (status: string) => normalizeCheckerStatus(status).includes('captcha')
// Hanya status login yang pasti. Jangan pakai includes('login') agar status seperti "login_required" tidak ikut lolos.
const isLoginStatus = (status: string) => ['login', 'loggedin', 'active', 'success'].includes(normalizeCheckerStatus(status))
const isSystemErrorStatus = (status: string) =>
  ['error', 'errorsistem', 'errorsystem', 'systemerror', 'internalerror', 'servererror', 'networkerror', 'timeout', 'timedout', 'temporarilyunavailable'].includes(
    normalizeCheckerStatus(status),
  )
const isRetryableStatus = (status: string) =>
  ['unregistered', 'failed'].includes(normalizeCheckerStatus(status)) || isSystemErrorStatus(status)

export async function getLastCheckBatch(userId: number): Promise<LastCheckBatch | null> {
  await ensureSetoranSchema()
  const batch = await one<{
    id: number
    total_count: number
    checked_count: number
    status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
    created_at: string
  }>(
    `SELECT id, total_count, checked_count, status, created_at::text
     FROM setoran_batches
     WHERE user_id = $1
     ORDER BY id DESC
     LIMIT 1`,
    [userId],
  )
  if (!batch) return null

  const posRow = await one<{ pos: number }>(
    `SELECT COUNT(*)::int AS pos
     FROM setoran_batches
     WHERE status IN ('QUEUED', 'PROCESSING') AND id < $1`,
    [batch.id],
  )

  const items = await query<BatchItemSummary>(
    `SELECT gmail, checker_status, outcome
     FROM setoran_batch_items
     WHERE batch_id = $1
     ORDER BY id ASC`,
    [batch.id],
  )

  return {
    ...batch,
    queue_position: batch.status === 'QUEUED' ? (posRow?.pos ?? 0) + 1 : 0,
    items,
  }
}

// Cek ulang otomatis dinonaktifkan: Gmail yang sudah masuk setoran tidak diproses lagi.
export async function requeueSystemErrors(): Promise<void> {
  // DIMATIKAN: Gmail yang sudah masuk setoran (termasuk yang Ditolak) tidak boleh diproses ulang.
  // Fungsi ini dibiarkan ada agar pemanggil lama (cron / halaman setoran) tidak error.
  return
}

// Hanya setoran yang dikembalikan admin DAN diizinkan setor ulang yang boleh ditimpa.
// Menunggu / Dicek / Disetujui / Ditolak / Dikembalikan tanpa izin tidak pernah disentuh.
const RESUBMIT_ONLY = `setoran.status = 'Dikembalikan' AND setoran.allow_resubmit = TRUE`

// Gmail yang sudah tercatat di setoran dan TIDAK boleh dicek / disetor lagi.
async function getLockedGmails(gmails: string[]): Promise<Set<string>> {
  if (!gmails.length) return new Set()
  const rows = await query<{ gmail: string }>(
    `SELECT lower(gmail) AS gmail FROM setoran
     WHERE lower(gmail) = ANY($1::text[]) AND NOT (status = 'Dikembalikan' AND allow_resubmit = TRUE)`,
    [gmails.map((g) => g.toLowerCase())],
  )
  return new Set(rows.map((r) => r.gmail))
}

// Operasi tulis ke DB diulang sebentar kalau gagal, supaya hasil "login" tidak hilang karena gangguan sesaat.
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= attempts) throw e
      await sleep(300 * i)
    }
  }
}

// Tandai item batch hanya yang masih PENDING (tidak menimpa hasil yang sudah final).
async function markItems(batchId: number, gmails: string[], outcome: string, checkerStatus: string) {
  if (!gmails.length) return
  await exec(
    `UPDATE setoran_batch_items SET outcome = $3, checker_status = $4
     WHERE batch_id = $1 AND gmail = ANY($2::text[]) AND outcome = 'PENDING'`,
    [batchId, gmails, outcome, checkerStatus],
  )
}

// Masukkan Gmail ke setoran sebagai "Menunggu". Mengembalikan Gmail yang BENAR-BENAR masuk.
async function insertMenunggu(
  batch: { user_id: number; sandi: string; room: string },
  gmails: string[],
  rate: number,
  checkerStatus: 'login' | null,
): Promise<Set<string>> {
  if (!gmails.length) return new Set()
  const rows = await withRetry(() =>
    query<{ gmail: string }>(
      `INSERT INTO setoran(user_id, gmail, sandi, room, nominal, deposit_amount, rate, credited_amount, status, allow_resubmit, checker_status)
       SELECT $1, g, $3, $4, $5, $5, $5, 0, 'Menunggu', FALSE, $6
       FROM unnest($2::text[]) AS g
       ON CONFLICT (gmail) DO UPDATE SET
         user_id = EXCLUDED.user_id, sandi = EXCLUDED.sandi, room = EXCLUDED.room,
         nominal = EXCLUDED.nominal, deposit_amount = EXCLUDED.deposit_amount, rate = EXCLUDED.rate,
         credited_amount = 0, status = 'Menunggu', allow_resubmit = FALSE, checker_status = EXCLUDED.checker_status,
         created_at = now(), processed_at = NULL
       WHERE ${RESUBMIT_ONLY}
       RETURNING lower(setoran.gmail) AS gmail`,
      [batch.user_id, gmails, batch.sandi, batch.room, rate, checkerStatus],
    ),
  )
  return new Set(rows.map((r) => r.gmail))
}

// Simpan hasil satu paket pengecekan ke database
async function applyCheckerWave(
  batch: { id: number; user_id: number; sandi: string; room: string },
  wave: { email: string; status: string }[],
  rate: number,
): Promise<void> {
  const accepted: string[] = []
  const retryable: Record<'unregistered' | 'failed' | 'system_error', string[]> = { unregistered: [], failed: [], system_error: [] }
  const captchas: string[] = []
  const rejected: string[] = []

  for (const r of wave) {
    const email = r.email.toLowerCase()
    if (isLoginStatus(r.status)) accepted.push(email)
    else if (isCaptchaStatus(r.status)) captchas.push(email)
    else if (isRetryableStatus(r.status)) {
      const mapped = isSystemErrorStatus(r.status) ? 'system_error' : (normalizeCheckerStatus(r.status) as 'unregistered' | 'failed')
      retryable[mapped].push(email)
    } else rejected.push(email)
  }

  // 1) LOGIN -> wajib masuk setoran. Item hanya ditandai ACCEPTED kalau benar-benar masuk.
  if (accepted.length) {
    const inserted = await insertMenunggu(batch, accepted, rate, 'login')
    await withRetry(async () => {
      await markItems(batch.id, accepted.filter((g) => inserted.has(g)), 'ACCEPTED', 'login')
      // Sudah ada di setoran (tidak boleh setor ulang): jangan ditimpa, tandai duplikat.
      await markItems(batch.id, accepted.filter((g) => !inserted.has(g)), 'REJECTED', 'duplicate')
    })
  }

  // 2) Captcha / unregistered / failed / error: dicatat sebagai Ditolak, TIDAK menimpa setoran yang sudah ada.
  const insertDitolak = (gmails: string[], checkerStatus: string) =>
    withRetry(() =>
      exec(
        `INSERT INTO setoran(user_id, gmail, sandi, room, nominal, deposit_amount, rate, credited_amount, status, allow_resubmit, checker_status, processed_at)
         SELECT $1, g, $3, $4, $5, $5, $5, 0, 'Ditolak', FALSE, $6, now()
         FROM unnest($2::text[]) AS g
         ON CONFLICT (gmail) DO UPDATE SET
           user_id = EXCLUDED.user_id, sandi = EXCLUDED.sandi, room = EXCLUDED.room,
           nominal = EXCLUDED.nominal, deposit_amount = EXCLUDED.deposit_amount, rate = EXCLUDED.rate,
           credited_amount = 0, status = 'Ditolak', allow_resubmit = FALSE, checker_status = EXCLUDED.checker_status,
           processed_at = now()
         WHERE ${RESUBMIT_ONLY}`,
        [batch.user_id, gmails, batch.sandi, batch.room, rate, checkerStatus],
      ),
    )

  if (captchas.length) {
    await insertDitolak(captchas, 'captcha')
    await withRetry(() => markItems(batch.id, captchas, 'REJECTED', 'captcha'))
  }
  for (const st of ['unregistered', 'failed', 'system_error'] as const) {
    const group = retryable[st]
    if (!group.length) continue
    await insertDitolak(group, st)
    await withRetry(() => markItems(batch.id, group, 'RETRYABLE', st))
  }
  if (rejected.length) await withRetry(() => markItems(batch.id, rejected, 'REJECTED', 'rejected'))
}

export async function processSetoranQueue(): Promise<void> {
  await ensureSetoranSchema()

  const batch = await tx(async (c) => {
    const lock = await one<{ locked: boolean }>('SELECT pg_try_advisory_xact_lock(982451653) AS locked', [], c)
    if (!lock?.locked) return null

    // Batch macet (tidak ada penanda hidup) dikembalikan ke antrean.
    await exec(
      `UPDATE setoran_batches
       SET status = 'QUEUED'
       WHERE status = 'PROCESSING' AND COALESCE(started_at, created_at) < now() - make_interval(mins => $1)`,
      [STALE_MINUTES],
      c,
    )

    // Hanya SATU batch yang boleh diproses pada satu waktu. Tanpa ini, polling halaman setoran
    // memicu worker kedua yang ikut mengecek Gmail yang sama (diproses dobel).
    const running = await one<{ id: number }>(`SELECT id FROM setoran_batches WHERE status = 'PROCESSING' LIMIT 1`, [], c)
    if (running) return null

    const nextBatch = await one<{ id: number; user_id: number; sandi: string; room: string }>(
      `SELECT id, user_id, sandi, room
       FROM setoran_batches
       WHERE status = 'QUEUED'
       ORDER BY id ASC
       LIMIT 1`,
      [],
      c,
    )
    if (!nextBatch) return null

    await exec(`UPDATE setoran_batches SET status = 'PROCESSING', started_at = now() WHERE id = $1`, [nextBatch.id], c)
    return nextBatch
  })

  if (!batch) return

  const heartbeat = () => exec('UPDATE setoran_batches SET started_at = now() WHERE id = $1', [batch.id])

  try {
    const candidates = await query<{ id: number; gmail: string }>(
      `SELECT id, gmail FROM setoran_batch_items WHERE batch_id = $1 AND outcome = 'PENDING' ORDER BY id ASC`,
      [batch.id],
    )
    const checkerAktif = batch.room === 'good' && (await isSetoranCheckerAktif())
    const rate = await getRate(batch.room)

    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const chunk = candidates.slice(i, i + CHUNK_SIZE)

      // Cek ulang ke setoran TEPAT sebelum paket dikirim: Gmail yang sudah masuk setoran
      // (Menunggu / Dicek / Disetujui / Ditolak / Dikembalikan tanpa izin) tidak pernah dicek lagi.
      const locked = await getLockedGmails(chunk.map((c) => c.gmail))
      const skipIds = chunk.filter((c) => locked.has(c.gmail.toLowerCase())).map((c) => c.id)
      if (skipIds.length) {
        await exec(
          `UPDATE setoran_batch_items SET outcome = 'REJECTED', checker_status = 'duplicate' WHERE id = ANY($1::int[]) AND outcome = 'PENDING'`,
          [skipIds],
        )
      }
      const gmails = chunk.filter((c) => !locked.has(c.gmail.toLowerCase())).map((c) => c.gmail.toLowerCase())

      if (gmails.length) {
        if (!checkerAktif) {
          const inserted = await insertMenunggu(batch, gmails, rate, null)
          await markItems(batch.id, gmails.filter((g) => inserted.has(g)), 'ACCEPTED', 'login')
          await markItems(batch.id, gmails.filter((g) => !inserted.has(g)), 'REJECTED', 'duplicate')
        } else {
          await heartbeat()
          const results = await callChecker(gmails)
          await applyCheckerWave(batch, results, rate)
        }
      }

      await heartbeat()
      if (checkerAktif && i + CHUNK_SIZE < candidates.length) await sleep(1500)
    }

    await exec(
      `UPDATE setoran_batches
       SET checked_count = total_count, status = 'COMPLETED', completed_at = now()
       WHERE id = $1`,
      [batch.id],
    )
  } catch (err) {
    // Sisa Gmail yang belum sempat diproses TIDAK dimasukkan ke setoran, jadi bisa disetor ulang.
    await exec(
      `UPDATE setoran_batch_items
       SET outcome = 'RETRYABLE', checker_status = 'system_error'
       WHERE batch_id = $1 AND outcome = 'PENDING'`,
      [batch.id],
    )
    await exec(
      `UPDATE setoran_batches
       SET checked_count = total_count, status = 'COMPLETED', error_message = $2, completed_at = now()
       WHERE id = $1`,
      [batch.id, err instanceof Error ? err.message : 'Gagal menghubungi server checker'],
    )
  }

  const hasMore = await one<{ id: number }>(`SELECT id FROM setoran_batches WHERE status = 'QUEUED' LIMIT 1`)
  if (hasMore) {
    await processSetoranQueue()
  }
}

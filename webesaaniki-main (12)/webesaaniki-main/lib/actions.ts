'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createHash, randomInt } from 'node:crypto'
import { createSession, destroySession, hashPassword, requireAdmin, requireUser, verifyPassword } from './auth'
import { ensureReferralSchema, ensureSetoranSchema, exec, getGenerateSettings, getLeaderboardSettings, getPreviousWeekLeaderboard, getRate, getReferralSettings, getSandiList, isRoomBuka, isSetoranCheckerAktif, isSetoranModeBuka, one, parseSetoranMode, query, SETORAN_MODE_KEY, SETORAN_MODE_LABEL, tx } from './db'
import { processSetoranQueue } from './setoran-queue'
import { after } from 'next/server'
import { rupiah } from './format'
import { getPayoutAccounts, savePayoutAccounts } from './payout-accounts'
import { isPushConfigured, sendPushToAll, sendPushToUser, type PushDeliveryResult } from './push'

export type RejectedGmail = { gmail: string; status: string }
export type ActionState = { ok?: boolean; msg?: string; data?: string[]; removed?: string[]; submitted?: string[]; remaining?: number; rejected?: RejectedGmail[] } | null

const GMAIL = /^[a-z0-9.+_-]+@gmail\.com$/
const USERNAME = /^[a-zA-Z0-9_.]{3,30}$/
const MAX_LINES = 1000

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const lines = (s: string) => [...new Set(s.split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean))]
const done = (msg: string): ActionState => {
  revalidatePath('/', 'layout')
  return { ok: true, msg }
}

async function sendPushSafely(send: () => Promise<PushDeliveryResult>) {
  try {
    return await send()
  } catch {
    return { configured: isPushConfigured(), sent: 0, expired: 0, failed: 1 }
  }
}

function pushSummary(result: PushDeliveryResult) {
  if (!result.configured) return ' Notifikasi HP belum dikirim: konfigurasi VAPID belum tersedia.'
  if (result.failed) return ` Notifikasi terkirim ke ${result.sent} perangkat; ${result.failed} gagal.`
  return ` Notifikasi terkirim ke ${result.sent} perangkat.`
}

export async function authAction(_: ActionState, f: FormData): Promise<ActionState> {
  const identifier = str(f, 'username')
  const password = String(f.get('password') ?? '')
  if (password.length < 6 || password.length > 100) return { msg: 'Password minimal 6 karakter' }

  let userId: number
  if (str(f, 'mode') === 'daftar') {
    if (!USERNAME.test(identifier)) return { msg: 'Username 3-30 karakter (huruf, angka, _ atau .)' }
    const username = identifier
    await ensureReferralSchema()
    const referralCode = str(f, 'referralCode').toUpperCase()
    const email = str(f, 'email').toLowerCase()
    const storedEmail = email || null
    const verificationCode = str(f, 'verificationCode')
    if (email && !GMAIL.test(email)) return { msg: 'Gmail wajib menggunakan alamat @gmail.com' }
    if (referralCode && !email) return { msg: 'Gmail terverifikasi wajib diisi jika menggunakan kode referral' }
    if (email && !/^\d{6}$/.test(verificationCode)) return { msg: 'Masukkan kode verifikasi Gmail 6 digit' }
    const deviceId = str(f, 'deviceId')
    if (!deviceId) return { msg: 'Perangkat tidak terdeteksi, silakan muat ulang halaman' }
    const deviceHash = createHash('sha256').update(deviceId).digest('hex')
    try {
      userId = await tx(async (c) => {
        const { n } = (await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM users', [], c))!
        const existingUsername = await one<{ id: number }>('SELECT id FROM users WHERE lower(username) = lower($1)', [username], c)
        if (existingUsername) throw new Error('USERNAME_USED')
        const existingDevice = await one<{ id: number }>('SELECT id FROM users WHERE device_hash = $1', [deviceHash], c)
        if (existingDevice) throw new Error('DEVICE_USED')
        if (email) {
          const verified = await one<{ email: string }>(
            "SELECT email FROM email_verifications WHERE email = $1 AND code = $2 AND expires_at > now()",
            [email, verificationCode], c,
          )
          if (!verified) throw new Error('EMAIL_INVALID')
        }
        const inviter = referralCode
          ? await one<{ id: number; referral_code: string }>('SELECT id, referral_code FROM users WHERE referral_code = $1', [referralCode], c)
          : null
        const role = n === 0 ? 'ADMIN' : 'USER'
        const hashedPassword = await hashPassword(password)
        const myReferralCode = 'ESAA' + Math.floor(100000 + Math.random() * 900000)
        const u = await one<{ id: number }>(
          'INSERT INTO users(username, password, role, referral_code, referred_by, device_hash, email) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
          [username, hashedPassword, role, myReferralCode, inviter?.id ?? null, deviceHash, storedEmail], c,
        )
        const newUserId = u!.id
        await exec('INSERT INTO account_history(user_id, event, device_hash) VALUES ($1, $2, $3)', [newUserId, 'REGISTER', deviceHash], c)
        if (email) {
          await exec('DELETE FROM email_verifications WHERE email = $1', [email], c)
        }
        return newUserId
      })
    } catch (e: any) {
      if (e.message === 'USERNAME_USED') return { msg: 'Username sudah digunakan, pilih yang lain' }
      if (e.message === 'DEVICE_USED') return { msg: 'Perangkat ini sudah pernah mendaftarkan akun. Setiap perangkat hanya boleh memiliki 1 akun.' }
      if (e.message === 'EMAIL_INVALID') return { msg: 'Kode verifikasi Gmail salah atau sudah kedaluwarsa' }
      return { msg: 'Pendaftaran gagal, silakan coba lagi' }
    }
  } else {
    const user = await one<{ id: number; password: string }>(
      `SELECT id, password FROM users
       WHERE lower(username) = lower($1) OR lower(email) = lower($1)
       ORDER BY CASE WHEN lower(username) = lower($1) THEN 0 ELSE 1 END
       LIMIT 1`,
      [identifier],
    )
    if (!user || !(await verifyPassword(password, user.password))) return { msg: 'Username atau password salah' }
    userId = user.id
  }

  await createSession(userId)
  redirect('/dashboard')
}

export async function logout() {
  await destroySession()
  redirect('/login')
}

export async function generateGmail(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const user = await requireUser()
  const settings = await getGenerateSettings()
  if (!settings.open) return { msg: 'Fitur Generate Gmail sedang ditutup oleh admin' }

  const amount = Number(str(f, 'amount') || '10')
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) return { msg: 'Jumlah generate harus antara 1 sampai 100 Gmail' }

  const usedRow = await one<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM generated_gmail_usage WHERE user_id = $1 AND generated_at >= CURRENT_DATE",
    [user.id],
  )
  const used = Number(usedRow?.count ?? 0)
  if (settings.dailyLimit > 0 && used + amount > settings.dailyLimit) {
    const remaining = Math.max(0, settings.dailyLimit - used)
    return { msg: `Batas harian generate Gmail Anda tersisa ${remaining}. Tidak dapat membuat ${amount} Gmail.` }
  }

  const generated: string[] = []
  const nameLen = settings.nameLength || 6
  const numLen = settings.numberLength || 3
  const prefix = settings.prefix || ''
  if (prefix.length + nameLen + numLen < 6 || prefix.length + nameLen + numLen > 30) {
    return { msg: 'Pola Gmail tidak valid: total karakter harus 6 sampai 30.' }
  }

  for (let i = 0; i < amount * 3 && generated.length < amount; i++) {
    const letters = 'abcdefghijklmnopqrstuvwxyz'
    let name = ''
    for (let c = 0; c < nameLen; c++) name += letters[randomInt(letters.length)]
    const num = randomInt(10 ** numLen).toString().padStart(numLen, '0')
    const gmail = `${prefix}${name}${num}@gmail.com`

    try {
      const inserted = await one<{ gmail: string }>(
        'INSERT INTO generated_gmails(user_id, gmail) VALUES ($1, $2) ON CONFLICT (gmail) DO NOTHING RETURNING gmail',
        [user.id, gmail],
      )
      if (inserted) {
        await exec('INSERT INTO generated_gmail_usage(user_id, gmail) VALUES ($1, $2) ON CONFLICT (gmail) DO NOTHING', [user.id, gmail])
        generated.push(inserted.gmail)
      }
    } catch {
      // ignore duplicate conflicts
    }
  }

  if (!generated.length) return { msg: 'Gagal membuat Gmail unik, silakan coba lagi beberapa saat.' }
  const newUsed = used + generated.length
  const remaining = settings.dailyLimit > 0 ? Math.max(0, settings.dailyLimit - newUsed) : undefined
  revalidatePath('/setoran')
  return { ok: true, msg: `Berhasil generate ${generated.length} Gmail baru`, data: generated, remaining }
}

export async function deleteGeneratedGmail(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const user = await requireUser()
  const gmail = str(f, 'gmail').toLowerCase()
  if (!gmail) return { msg: 'Gmail tidak valid' }
  await exec('DELETE FROM generated_gmails WHERE user_id = $1 AND lower(gmail) = $2', [user.id, gmail])
  revalidatePath('/setoran')
  return { ok: true, msg: 'Gmail berhasil dihapus dari daftar', removed: [gmail] }
}

export async function deleteAllGeneratedGmail(_: ActionState): Promise<ActionState> {
  await ensureSetoranSchema()
  const user = await requireUser()
  await exec('DELETE FROM generated_gmails WHERE user_id = $1', [user.id])
  revalidatePath('/setoran')
  return { ok: true, msg: 'Semua Gmail berhasil dihapus' }
}

export async function ubahGenerateSettings(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const open = str(f, 'open') === '1' ? 1 : 0
  const required = str(f, 'required') === '1' ? 1 : 0
  const limit = Number(str(f, 'dailyLimit'))
  const nameLength = Number(str(f, 'nameLength'))
  const numberLength = Number(str(f, 'numberLength'))
  const prefix = str(f, 'prefix').toLowerCase()
  if (!Number.isInteger(limit) || limit < 0 || limit > 100000) return { msg: 'Batas harian harus 0 sampai 100000 (0 = tanpa batas)' }
  if (!Number.isInteger(nameLength) || nameLength < 2 || nameLength > 20) return { msg: 'Panjang huruf random harus 2 sampai 20 karakter' }
  if (!Number.isInteger(numberLength) || numberLength < 1 || numberLength > 8) return { msg: 'Panjang angka harus 1 sampai 8 karakter' }
  if (prefix.length > 20 || !/^[a-z0-9.]*$/.test(prefix) || prefix.startsWith('.') || prefix.endsWith('.') || prefix.includes('..')) {
    return { msg: 'Awalan hanya boleh berisi huruf, angka, dan titik; titik tidak boleh berurutan atau di ujung.' }
  }
  const totalLength = prefix.length + nameLength + numberLength
  if (totalLength < 6 || totalLength > 30) return { msg: 'Total karakter Gmail harus 6 sampai 30, termasuk awalan.' }
  await exec("INSERT INTO settings(key, value) VALUES ('generate_gmail_open', $1), ('generate_gmail_required', $2), ('generate_gmail_daily_limit', $3), ('generate_gmail_name_length', $4), ('generate_gmail_number_length', $5) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [open, required, limit, nameLength, numberLength])
  await exec("INSERT INTO app_content(key, value) VALUES ('generate_gmail_prefix', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [prefix])
  return done('Pengaturan Generate Gmail berhasil disimpan')
}

export async function kirimSetoran(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const user = await requireUser()
  // `mode` hanya dikirim dari halaman /setoran (Room Generate / Room Bebas). Keduanya masuk room "good".
  // Tanpa mode (halaman captcha) perilaku lama dipertahankan.
  const mode = parseSetoranMode(str(f, 'mode'))
  const room = mode ? 'good' : str(f, 'room') === 'captcha' ? 'captcha' : 'good'
  if (!(await isRoomBuka(room))) return { msg: `Setoran Gmail ${room === 'captcha' ? 'Captcha' : 'Good'} sedang ditutup oleh admin` }
  if (mode && !(await isSetoranModeBuka(mode))) return { msg: `${SETORAN_MODE_LABEL[mode]} sedang ditutup oleh admin` }
  const sandi = str(f, 'sandi')
  if (!(await getSandiList(room)).includes(sandi)) return { msg: 'Pilih password yang valid untuk room ini' }
  const list = lines(str(f, 'gmail'))
  if (!list.length) return { msg: 'Masukkan minimal 1 Gmail' }

  // Room Generate selalu wajib Gmail hasil generate; Room Bebas tidak pernah; tanpa mode ikut pengaturan "wajib generate".
  const mustBeGenerated = mode ? mode === 'generate' : (await getGenerateSettings()).required
  if (mustBeGenerated) {
    const owned = await query<{ gmail: string }>('SELECT gmail FROM generated_gmails WHERE user_id = $1 AND gmail = ANY($2::text[])', [user.id, list])
    const ownedSet = new Set(owned.map((row) => row.gmail))
    const notOwned = list.filter((gmail) => !ownedSet.has(gmail))
    if (notOwned.length) return { msg: `${mode === 'generate' ? 'Room Generate hanya menerima Gmail hasil Generate Gmail akun ini' : 'Gmail wajib berasal dari Generate Gmail akun ini'}: ${notOwned.slice(0, 3).join(', ')}` }
  }
  if (list.length > MAX_LINES) return { msg: `Maksimal ${MAX_LINES} Gmail per kiriman` }
  const invalid = list.filter((g) => !GMAIL.test(g))
  if (invalid.length) return { msg: `Format Gmail tidak valid: ${invalid.slice(0, 3).join(', ')}` }

  // Cek "sudah disetor / sudah di antrean" dan pembuatan batch dilakukan dalam satu transaksi
  // yang diserialkan, supaya dua kiriman bersamaan tidak memasukkan Gmail yang sama dua kali.
  const queued = await tx(async (c) => {
    await exec('SELECT pg_advisory_xact_lock(982451654)', [], c)
    const locked = new Set(
      (
        await query<{ gmail: string }>(
          "SELECT lower(gmail) AS gmail FROM setoran WHERE lower(gmail) = ANY($1::text[]) AND NOT (status = 'Dikembalikan' AND allow_resubmit = TRUE)",
          [list],
          c,
        )
      ).map((row) => row.gmail),
    )
    const inActiveQueue = new Set(
      (
        await query<{ gmail: string }>(
          "SELECT lower(i.gmail) AS gmail FROM setoran_batch_items i JOIN setoran_batches b ON b.id = i.batch_id WHERE lower(i.gmail) = ANY($1::text[]) AND b.status IN ('QUEUED', 'PROCESSING') AND i.outcome = 'PENDING'",
          [list],
          c,
        )
      ).map((row) => row.gmail),
    )
    const toQueue = list.filter((g) => !locked.has(g) && !inActiveQueue.has(g))
    if (!toQueue.length) return null
    const created = await one<{ id: number }>(
      `INSERT INTO setoran_batches (user_id, sandi, room, total_count, checked_count, status)
       VALUES ($1, $2, $3, $4, 0, 'QUEUED')
       RETURNING id`,
      [user.id, sandi, room, toQueue.length],
      c,
    )
    await exec(
      `INSERT INTO setoran_batch_items (batch_id, gmail, outcome)
       SELECT $1, g, 'PENDING' FROM unnest($2::text[]) AS g`,
      [created!.id, toQueue],
      c,
    )
    return { batch: created!, toQueue }
  })
  if (!queued) {
    return { msg: 'Semua Gmail sudah pernah disetor atau sedang berada dalam antrean pengecekan.' }
  }
  const { batch, toQueue } = queued

  after(() => processSetoranQueue())

  const skippedCount = list.length - toQueue.length
  const extraMsg = skippedCount > 0 ? ` (${skippedCount} dilewati karena sudah ada di antrean/setoran)` : ''
  revalidatePath('/setoran')
  revalidatePath('/riwayat-setoran')
  return {
    ok: true,
    msg: `${toQueue.length} Gmail masuk ke antrian pengecekan (Batch #${batch.id})${extraMsg}. Klik "Hasil Pengecekan Terakhir" untuk memantau status.`,
  }
}

export async function aturNokos(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const aktif = str(f, 'aksi') === 'aktif'
  await exec("INSERT INTO settings(key, value) VALUES ('nokos_open', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [aktif ? 1 : 0])
  revalidatePath('/nokos')
  revalidatePath('/dashboard')
  return done(`Halaman Nokos OTP ${aktif ? 'diaktifkan' : 'dimatikan'}`)
}

export async function aturCheckerSetoran(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const aktif = str(f, 'aksi') === 'aktif'
  await exec("INSERT INTO settings(key, value) VALUES ('setoran_checker_good', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [aktif ? 1 : 0])
  return done(`Checker otomatis setoran Gmail Good ${aktif ? 'diaktifkan' : 'dimatikan'}`)
}

export async function tambahGmailCaptcha(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const admin = await requireAdmin()
  const list = lines(str(f, 'gmail'))
  if (!list.length) return { msg: 'Tempel minimal 1 Gmail' }
  if (list.length > MAX_LINES) return { msg: `Maksimal ${MAX_LINES} Gmail` }
  const invalid = list.filter((gmail) => !GMAIL.test(gmail))
  if (invalid.length) return { msg: `Email tidak valid: ${invalid.slice(0, 3).join(', ')}` }
  const rate = await getRate('captcha')
  const unique = [...new Set(list)]
  const changed = await exec(
    "INSERT INTO setoran(user_id, gmail, sandi, room, nominal, deposit_amount, rate, credited_amount, status, allow_resubmit) SELECT $1, g, '', 'captcha', $2, $2, $2, 0, 'Menunggu', FALSE FROM unnest($3::text[]) AS g ON CONFLICT (gmail) DO UPDATE SET user_id = EXCLUDED.user_id, room = 'captcha', nominal = EXCLUDED.nominal, deposit_amount = EXCLUDED.deposit_amount, rate = EXCLUDED.rate, credited_amount = 0, status = 'Menunggu', allow_resubmit = FALSE, created_at = now(), processed_at = NULL",
    [admin.id, rate, unique],
  )
  revalidatePath('/admin')
  return done(`${changed} Gmail Captcha berhasil ditambahkan`)
}

export async function bulkRoom(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const room = str(f, 'room') === 'captcha' ? 'captcha' : 'good'
  const ids = str(f, 'ids').split(',').map(Number).filter(Boolean)
  if (!ids.length) return { msg: 'Pilih setidaknya satu setoran' }
  await exec("UPDATE setoran SET room = $1 WHERE id = ANY($2::int[])", [room, ids])
  revalidatePath('/admin')
  return done(`Room berhasil diubah ke ${room} untuk ${ids.length} setoran`)
}

export async function bulkRate(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const rate = Number(str(f, 'rate'))
  if (!Number.isInteger(rate) || rate < 1) return { msg: 'Rate nominal tidak valid' }
  const ids = str(f, 'ids').split(',').map(Number).filter(Boolean)
  const gmails = lines(str(f, 'gmail'))
  if (!ids.length && !gmails.length) return { msg: 'Masukkan minimal satu Gmail atau pilih setoran' }
  const changed = ids.length
    ? await exec(
        "UPDATE setoran SET nominal = $1, deposit_amount = $1, rate = $1, credited_amount = CASE WHEN status = 'Disetujui' THEN $1 ELSE 0 END WHERE id = ANY($2::int[])",
        [rate, ids],
      )
    : await exec(
        "UPDATE setoran SET nominal = $1, deposit_amount = $1, rate = $1, credited_amount = CASE WHEN status = 'Disetujui' THEN $1 ELSE 0 END WHERE lower(gmail) = ANY($2::text[])",
        [rate, gmails],
      )
  if (!changed) return { msg: 'Tidak ada setoran yang cocok dengan pilihan tersebut' }
  revalidatePath('/admin')
  return done(`Nominal/rate berhasil diperbarui ke ${rupiah(rate)} untuk ${changed} setoran`)
}

export async function bulkReturn(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const ids = str(f, 'ids').split(',').map(Number).filter(Boolean)
  const gmails = lines(str(f, 'gmail'))
  const allowResubmit = ['1', 'true'].includes(str(f, 'allowResubmit'))
  if (!ids.length && !gmails.length) return { msg: 'Masukkan minimal satu Gmail atau pilih setoran' }
  const changed = ids.length
    ? await exec(
        "UPDATE setoran SET status = 'Dikembalikan', credited_amount = 0, allow_resubmit = $2, processed_at = now() WHERE id = ANY($1::int[])",
        [ids, allowResubmit],
      )
    : await exec(
        "UPDATE setoran SET status = 'Dikembalikan', credited_amount = 0, allow_resubmit = $2, processed_at = now() WHERE lower(gmail) = ANY($1::text[])",
        [gmails, allowResubmit],
      )
  if (!changed) return { msg: 'Tidak ada setoran yang cocok dengan pilihan tersebut' }
  revalidatePath('/admin')
  return done(`${changed} setoran dikembalikan ${allowResubmit ? '(diizinkan setor ulang)' : '(tanpa setor ulang)'}`)
}

export async function prosesGmail(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await ensureReferralSchema()
  await requireAdmin()
  const rawAksi = str(f, 'aksi').toLowerCase()
  const aksi = rawAksi === 'setuju' || rawAksi === 'disetujui' ? 'setujui' : rawAksi === 'tolak' ? 'tolak' : rawAksi === 'dicek' ? 'dicek' : rawAksi
  if (!['setujui', 'tolak', 'dicek', 'menunggu'].includes(aksi)) return { msg: 'Aksi tidak valid' }
  const targetStatus = aksi === 'setujui' ? 'Disetujui' : aksi === 'dicek' ? 'Dicek' : aksi === 'menunggu' ? 'Menunggu' : 'Ditolak'
  const approve = aksi === 'setujui'
  const isChecking = aksi === 'dicek'
  const isPending = aksi === 'menunggu'
  const list = lines(str(f, 'gmail'))
  if (!list.length) return { msg: 'Masukkan minimal 1 Gmail' }
  if (list.length > MAX_LINES) return { msg: `Maksimal ${MAX_LINES} Gmail per proses` }

  const r = await tx(async (c) => {
    const found = await c.query<{ status: string }>('SELECT status FROM setoran WHERE gmail = ANY($1::text[])', [list])
    const sudah = found.rows.filter((row) =>
      isChecking ? row.status !== 'Menunggu'
        : isPending ? row.status !== 'Dicek'
          : !['Menunggu', 'Dicek'].includes(row.status),
    ).length

    let updated: { rows: { user_id: number; amount: number }[]; rowCount: number | null }
    if (isChecking) {
      const res = await c.query<{ user_id: number; amount: number }>(
        "UPDATE setoran SET status = 'Dicek', processed_at = now() WHERE gmail = ANY($1::text[]) AND status = 'Menunggu' RETURNING user_id, 0 AS amount",
        [list]
      )
      updated = { rows: res.rows, rowCount: res.rowCount }
    } else if (isPending) {
      const res = await c.query<{ user_id: number; amount: number }>(
        "UPDATE setoran SET status = 'Menunggu', credited_amount = 0, processed_at = NULL WHERE gmail = ANY($1::text[]) AND status = 'Dicek' RETURNING user_id, 0 AS amount",
        [list]
      )
      updated = { rows: res.rows, rowCount: res.rowCount }
    } else {
      const res = await c.query<{ user_id: number; amount: number }>(
        "UPDATE setoran SET status = $1, credited_amount = CASE WHEN $1 = 'Disetujui' THEN rate ELSE 0 END, processed_at = now() WHERE gmail = ANY($2::text[]) AND status IN ('Menunggu', 'Dicek') RETURNING user_id, credited_amount AS amount",
        [targetStatus, list]
      )
      updated = { rows: res.rows, rowCount: res.rowCount }
    }

    const approvedAmounts = new Map<number, { count: number; amount: number }>()
    if (approve) {
      for (const row of updated.rows) {
        const amount = Number(row.amount)
        await c.query('UPDATE users SET saldo = saldo + $1 WHERE id = $2', [amount, row.user_id])
        const summary = approvedAmounts.get(row.user_id) ?? { count: 0, amount: 0 }
        summary.count += 1
        summary.amount += amount
        approvedAmounts.set(row.user_id, summary)
      }
    }
    const approvedUsers = Array.from(approvedAmounts, ([userId, summary]) => ({ userId, ...summary }))
    const count = updated.rowCount ?? 0
    return {
      menunggu: isPending ? count : 0,
      disetujui: approve ? count : 0,
      dicek: isChecking ? count : 0,
      ditolak: aksi === 'tolak' ? count : 0,
      sudah,
      tidakAda: list.length - found.rows.length,
      saldo: approvedUsers.reduce((total, user) => total + user.amount, 0),
      approvedUsers,
    }
  })

  let pushInfo = ''
  if (approve && r.approvedUsers.length) {
    const pushResults: PushDeliveryResult[] = []
    for (let offset = 0; offset < r.approvedUsers.length; offset += 20) {
      const batch = r.approvedUsers.slice(offset, offset + 20)
      const batchResults = await Promise.all(
        batch.map(({ userId, count, amount }) =>
          sendPushSafely(() =>
            sendPushToUser(
              userId,
              'Setoran Gmail disetujui',
              `${count} Gmail disetujui. Total nominal yang ditambahkan: ${rupiah(amount)}.`,
              '/dashboard',
            ),
          ),
        ),
      )
      pushResults.push(...batchResults)
    }
    const combinedPushResult = pushResults.reduce<PushDeliveryResult>(
      (combined, result) => ({
        configured: combined.configured && result.configured,
        sent: combined.sent + result.sent,
        expired: combined.expired + result.expired,
        failed: combined.failed + result.failed,
      }),
      { configured: true, sent: 0, expired: 0, failed: 0 },
    )
    pushInfo = pushSummary(combinedPushResult)
  }

  revalidatePath('/riwayat-setoran')
  revalidatePath('/admin')
  return done(
    `Total ${list.length} · Menunggu ${r.menunggu} · Dicek ${r.dicek} · Disetujui ${r.disetujui} · Ditolak ${r.ditolak} · Tidak diubah ${r.sudah} · Tidak ditemukan ${r.tidakAda} · Saldo ditambahkan ${rupiah(r.saldo)}${pushInfo}`,
  )
}

export async function claimLeaderboard(_: ActionState, _f: FormData): Promise<ActionState> {
  await ensureReferralSchema()
  const user = await requireUser()
  const leaderboard = await getPreviousWeekLeaderboard(user.id)
  const userScore = leaderboard.rows.find((row) => row.user_id === user.id)
  if (!userScore || !leaderboard.weekStart) return { msg: 'Anda tidak masuk dalam peringkat 3 besar pekan sebelumnya' }
  if (leaderboard.alreadyClaimed) return { msg: 'Hadiah leaderboard pekan sebelumnya sudah pernah diklaim' }

  const { rewards, thresholds } = await getLeaderboardSettings()
  const rewardAmount = rewards[userScore.rank - 1]
  const threshold = thresholds[userScore.rank - 1]
  if (!Number.isSafeInteger(rewardAmount) || rewardAmount < 1 || !Number.isSafeInteger(threshold) || threshold < 1) {
    return { msg: 'Pengaturan reward leaderboard belum valid' }
  }
  if (userScore.approved < threshold) {
    return { msg: `Anda belum mencapai batas minimal ${threshold} Gmail disetujui untuk klaim peringkat ${userScore.rank}` }
  }

  try {
    await tx(async (c) => {
      const claimed = await one<{ id: number }>(
        `INSERT INTO leaderboard_claims(user_id, week_start, rank, amount)
         VALUES ($1, $2::date, $3, $4)
         ON CONFLICT (user_id, week_start) DO NOTHING
         RETURNING id`,
        [user.id, leaderboard.weekStart, userScore.rank, rewardAmount],
        c,
      )
      if (!claimed) throw new Error('ALREADY_CLAIMED')
      await exec('UPDATE users SET saldo = saldo + $1 WHERE id = $2', [rewardAmount, user.id], c)
    })
  } catch (e: unknown) {
    if (e instanceof Error && e.message === 'ALREADY_CLAIMED') {
      return { msg: 'Hadiah leaderboard pekan sebelumnya sudah pernah diklaim' }
    }
    return { msg: 'Gagal mengklaim hadiah' }
  }

  revalidatePath('/dashboard')
  revalidatePath('/leaderboard')
  return done(`Berhasil klaim hadiah peringkat ${userScore.rank} sebesar ${rupiah(rewardAmount)}!`)
}

export async function ubahLeaderboard(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureReferralSchema()
  await requireAdmin()
  const rewards = [1, 2, 3].map((rank) => Number(str(f, `reward${rank}`)))
  const thresholds = [1, 2, 3].map((rank) => Number(str(f, `threshold${rank}`)))
  const values = [...rewards, ...thresholds]
  if (values.some((value) => !Number.isInteger(value) || value < 1 || value > 2_147_483_647)) {
    return { msg: 'Reward dan ambang leaderboard harus berupa angka bulat lebih dari 0' }
  }
  await exec("INSERT INTO settings(key, value) VALUES ('leaderboard_reward_1', $1), ('leaderboard_reward_2', $2), ('leaderboard_reward_3', $3), ('leaderboard_threshold_1', $4), ('leaderboard_threshold_2', $5), ('leaderboard_threshold_3', $6) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", values)
  return done('Pengaturan leaderboard berhasil disimpan')
}

export async function ubahReferral(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureReferralSchema()
  await requireAdmin()
  const reward = Number(str(f, 'reward'))
  const threshold = Number(str(f, 'threshold'))
  const minActive = Number(str(f, 'minActive'))
  if (!Number.isInteger(reward) || reward < 1 || !Number.isInteger(threshold) || threshold < 1) return { msg: 'Target undangan dan reward minimal 1' }
  if (!Number.isInteger(minActive) || minActive < 0) return { msg: 'Syarat teman setor tidak valid' }
  if (minActive > threshold) return { msg: 'Syarat teman setor tidak boleh melebihi target undangan' }
  await exec("INSERT INTO settings(key, value) VALUES ('referral_reward', $1), ('referral_threshold', $2), ('referral_min_active', $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [reward, threshold, minActive])
  revalidatePath('/dashboard')
  return done('Pengaturan referral berhasil disimpan')
}

const REFERRAL_KETERANGAN = 'Reward Referral'

export async function tarikRewardReferral(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await ensureReferralSchema()
  const user = await requireUser()
  const nomor = str(f, 'nomor').replace(/[^0-9]/g, '')
  const nama = str(f, 'nama').trim()
  if (nomor.length < 10 || nomor.length > 15) return { msg: 'Nomor DANA tidak valid (10–15 digit)' }
  if (nama.length < 2 || nama.length > 60) return { msg: 'Nama pemilik DANA wajib diisi' }
  const { reward, threshold, minActive } = await getReferralSettings()
  if (!reward || !threshold) return { msg: 'Program referral sedang tidak aktif' }
  try {
    await tx(async (c) => {
      const me = await one<{ claimed: number }>('SELECT referral_claimed_invites AS claimed FROM users WHERE id = $1 FOR UPDATE', [user.id], c)
      // Batas 1x klaim per user (klaim yang ditolak admin tidak dihitung)
      const pernah = await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM penarikan WHERE user_id = $1 AND keterangan = $2 AND status <> 'Ditolak'", [user.id, REFERRAL_KETERANGAN], c)
      if ((pernah?.n ?? 0) > 0) throw new Error('SUDAH_KLAIM')
      const inv = await one<{ invited: number }>('SELECT COUNT(*)::int AS invited FROM users WHERE referred_by = $1', [user.id], c)
      if ((inv?.invited ?? 0) - (me?.claimed ?? 0) < threshold) throw new Error('TARGET_BELUM')
      const act = await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM users r WHERE r.referred_by = $1 AND EXISTS (SELECT 1 FROM setoran s WHERE s.user_id = r.id AND s.status = 'Disetujui')", [user.id], c)
      if ((act?.n ?? 0) < minActive) throw new Error('SETOR_BELUM')
      await exec('UPDATE users SET referral_claimed_invites = referral_claimed_invites + $1 WHERE id = $2', [threshold, user.id], c)
      await exec(
        'INSERT INTO penarikan(user_id, metode, tujuan, nominal, status, keterangan, nama_pemilik, referral_invites) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [user.id, 'DANA', nomor, reward, 'Menunggu', REFERRAL_KETERANGAN, nama, threshold], c,
      )
    })
  } catch (e: any) {
    if (e.message === 'SUDAH_KLAIM') return { msg: 'Reward referral sudah diklaim, tidak bisa klaim lagi' }
    if (e.message === 'SETOR_BELUM') return { msg: `Minimal ${minActive} teman yang diundang harus punya setoran disetujui` }
    if (e.message === 'TARGET_BELUM') return { msg: `Target ${threshold} undangan belum tercapai` }
    return { msg: 'Penarikan reward gagal, silakan coba lagi' }
  }
  revalidatePath('/dashboard')
  revalidatePath('/riwayat-penarikan')
  revalidatePath('/admin/penarikan')
  return done(`Reward referral ${rupiah(reward)} dikirim ke penarikan admin`)
}

export async function ubahRate(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const rate = Number(str(f, 'rate'))
  const room = str(f, 'room') === 'captcha' ? 'captcha' : 'good'
  if (!Number.isInteger(rate) || rate < 0) return { msg: 'Rate tidak valid' }
  const key = room === 'captcha' ? 'rate_captcha' : 'rate'
  await exec('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, rate])
  revalidatePath('/admin')
  revalidatePath('/setoran')
  revalidatePath('/setoran-captcha')
  return done(`Rate Gmail ${room === 'captcha' ? 'Captcha' : 'Good'} berhasil diubah menjadi ${rupiah(rate)}`)
}

export async function aturSetoran(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const buka = str(f, 'aksi') === 'buka' ? 1 : 0
  const room = str(f, 'room') === 'captcha' ? 'captcha' : 'good'
  const key = room === 'captcha' ? 'buka_captcha' : 'buka_good'
  const sebelumnyaBuka = await isRoomBuka(room)
  await exec('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, buka])
  revalidatePath('/admin')
  revalidatePath('/setoran')
  revalidatePath('/setoran-captcha')

  const namaRoom = `Gmail ${room === 'captcha' ? 'Captcha' : 'Good'}`
  const berubah = sebelumnyaBuka !== (buka === 1)
  const pushInfo = berubah
    ? pushSummary(await sendPushSafely(() => sendPushToAll(
      `Setoran ${namaRoom} ${buka ? 'dibuka' : 'ditutup'}`,
      `Admin ${buka ? 'membuka' : 'menutup'} setoran ${namaRoom}.`,
      room === 'captcha' ? '/setoran-captcha' : '/setoran',
    )))
    : ''

  return done(`Room setoran ${namaRoom} berhasil ${buka ? 'dibuka' : 'ditutup'}.${pushInfo}`)
}

export async function aturRoomSetoran(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const mode = parseSetoranMode(str(f, 'mode'))
  if (!mode) return { msg: 'Room tidak dikenal' }
  const buka = str(f, 'aksi') === 'buka'
  const sebelumnyaBuka = await isSetoranModeBuka(mode)
  await exec('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [SETORAN_MODE_KEY[mode], buka ? 1 : 0])
  revalidatePath('/admin')
  revalidatePath('/setoran')

  const nama = SETORAN_MODE_LABEL[mode]
  const pushInfo = sebelumnyaBuka !== buka
    ? pushSummary(await sendPushSafely(() => sendPushToAll(
      `${nama} ${buka ? 'dibuka' : 'ditutup'}`,
      `Admin ${buka ? 'membuka' : 'menutup'} ${nama} di menu Setoran.`,
      '/setoran',
    )))
    : ''

  return done(`${nama} berhasil ${buka ? 'dibuka' : 'ditutup'}.${pushInfo}`)
}

export async function buatPengumuman(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const title = str(f, 'title')
  const message = str(f, 'message')
  if (!title || !message) return { msg: 'Judul dan isi pengumuman wajib diisi' }
  await exec('INSERT INTO announcements(title, message) VALUES ($1, $2)', [title, message])
  const pushRes = await sendPushSafely(() => sendPushToAll('Pengumuman Baru: ' + title, message, '/dashboard'))
  revalidatePath('/dashboard')
  revalidatePath('/admin')
  return done('Pengumuman berhasil dibuat.' + pushSummary(pushRes))
}

export async function hapusPengumuman(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const id = Number(str(f, 'id'))
  if (!id) return { msg: 'ID tidak valid' }
  await exec('DELETE FROM announcements WHERE id = $1', [id])
  revalidatePath('/dashboard')
  revalidatePath('/admin')
  return done('Pengumuman berhasil dihapus')
}

export async function ubahSetoranFoto(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const url = str(f, 'url')
  if (!url) return { msg: 'URL foto wajib diisi' }
  await exec(
    "INSERT INTO app_content(key, value) VALUES ('setoran_photo', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [url],
  )
  revalidatePath('/setoran')
  revalidatePath('/admin')
  return done('Foto informasi setoran berhasil diperbarui')
}

export async function hapusSetoranFoto(_: ActionState): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  await exec("DELETE FROM app_content WHERE key = 'setoran_photo'")
  revalidatePath('/setoran')
  revalidatePath('/admin')
  return done('Foto informasi setoran berhasil dihapus')
}

export async function ubahRules(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const rules = str(f, 'rules')
  await exec(
    "INSERT INTO app_content(key, value) VALUES ('setoran_rules', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [rules],
  )
  revalidatePath('/setoran')
  revalidatePath('/admin')
  return done('Peraturan setoran berhasil diperbarui')
}

export async function ubahSandi(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await requireAdmin()
  const room = str(f, 'room') === 'captcha' ? 'captcha' : 'good'
  const sandi = str(f, 'sandi')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (!sandi.length) return { msg: 'Masukkan minimal 1 sandi' }
  await tx(async (c) => {
    await exec('DELETE FROM sandi_opsi WHERE room = $1', [room], c)
    for (let i = 0; i < sandi.length; i++) {
      await exec('INSERT INTO sandi_opsi(nama, urut, room) VALUES ($1, $2, $3) ON CONFLICT (nama, room) DO UPDATE SET urut = $2', [sandi[i], i + 1, room], c)
    }
  })
  revalidatePath('/setoran')
  revalidatePath('/setoran-captcha')
  revalidatePath('/admin')
  return done(`Pilihan sandi room ${room === 'captcha' ? 'Captcha' : 'Good'} berhasil diperbarui`)
}

export async function resetUserPassword(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  await ensureReferralSchema()
  await requireAdmin()
  const identifier = str(f, 'identifier').trim()
  const newPassword = str(f, 'password')
  const confirmPassword = str(f, 'confirmPassword')
  if (!identifier) return { msg: 'Username atau email wajib diisi' }
  if (newPassword.length < 6 || newPassword.length > 128) return { msg: 'Password minimal 6 karakter' }
  if (newPassword !== confirmPassword) return { msg: 'Konfirmasi password tidak sama' }
  const target = await one<{ id: number; username: string }>(
    'SELECT id, username FROM users WHERE lower(username) = lower($1) OR lower(email) = lower($1) LIMIT 1',
    [identifier],
  )
  if (!target) return { msg: 'User tidak ditemukan' }
  const hashedPassword = await hashPassword(newPassword)
  await exec('UPDATE users SET password = $1 WHERE id = $2', [hashedPassword, target.id])
  await exec('DELETE FROM sessions WHERE user_id = $1', [target.id])
  revalidatePath('/admin')
  return done(`Password user ${target.username} berhasil direset`)
}

export async function simpanProfil(_: ActionState, f: FormData): Promise<ActionState> {
  const user = await requireUser()
  const danaName = str(f, 'danaName')
  const danaNumber = str(f, 'danaNumber')
  const seaBankName = str(f, 'seabankName')
  const seaBankNumber = str(f, 'seabankNumber')

  if (Boolean(danaName) !== Boolean(danaNumber)) {
    return { msg: 'Isi nama dan nomor DANA secara bersamaan, atau kosongkan keduanya.' }
  }
  if (Boolean(seaBankName) !== Boolean(seaBankNumber)) {
    return { msg: 'Isi nama dan nomor rekening SeaBank secara bersamaan, atau kosongkan keduanya.' }
  }
  if (danaName.length > 80 || (danaNumber && !/^\d{8,20}$/.test(danaNumber))) {
    return { msg: 'Nama atau nomor DANA tidak valid.' }
  }
  if (seaBankName.length > 80 || (seaBankNumber && !/^\d{8,20}$/.test(seaBankNumber))) {
    return { msg: 'Nama atau nomor rekening SeaBank tidak valid.' }
  }

  await savePayoutAccounts(user.id, {
    DANA: danaName ? { name: danaName, number: danaNumber } : null,
    SeaBank: seaBankName ? { name: seaBankName, number: seaBankNumber } : null,
  })

  revalidatePath('/profil')
  revalidatePath('/penarikan')
  return done('Rekening tujuan berhasil diperbarui')
}

export async function tarik(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const user = await requireUser()
  const metode = str(f, 'metode')
  const nominal = Number(str(f, 'nominal'))
  if (!['DANA', 'SeaBank'].includes(metode)) return { msg: 'Metode penarikan tidak valid' }
  const payoutAccounts = await getPayoutAccounts(user.id)
  const account = metode === 'DANA' ? payoutAccounts.DANA : payoutAccounts.SeaBank
  const tujuan = account?.number.trim() ?? ''
  if (!tujuan) return { msg: 'Rekening tujuan tidak ditemukan. Perbarui rekening di halaman Profil.' }
  const minimum = metode === 'SeaBank' ? 10000 : 1000
  if (!Number.isInteger(nominal) || nominal < minimum) {
    return { msg: `Minimal penarikan ${metode} adalah Rp ${rupiah(minimum)}` }
  }

  try {
    await tx(async (c) => {
      const u = (await one<{ saldo: number }>('SELECT saldo FROM users WHERE id = $1 FOR UPDATE', [user.id], c))!
      if (u.saldo < nominal) throw new Error('SALDO_KURANG')
      await exec('UPDATE users SET saldo = saldo - $1 WHERE id = $2', [nominal, user.id], c)
      await exec('INSERT INTO penarikan(user_id, metode, tujuan, nominal, status) VALUES ($1, $2, $3, $4, $5)', [user.id, metode, tujuan, nominal, 'Menunggu'], c)
    })
  } catch (e: any) {
    if (e.message === 'SALDO_KURANG') return { msg: 'Saldo Anda tidak mencukupi untuk penarikan ini' }
    return { msg: 'Penarikan gagal, silakan coba lagi' }
  }

  revalidatePath('/penarikan')
  revalidatePath('/dashboard')
  revalidatePath('/riwayat-penarikan')
  return done('Permintaan penarikan berhasil dikirim dan menunggu persetujuan admin')
}

export async function prosesPenarikan(_: ActionState, f: FormData): Promise<ActionState> {
  await ensureSetoranSchema()
  const admin = await requireAdmin()
  const id = Number(str(f, 'id'))
  const action = str(f, 'aksi')
  if (!id || !['Diproses', 'Disetujui', 'Ditolak'].includes(action)) return { msg: 'Aksi tidak valid' }

  await ensureReferralSchema()
  const p = await one<{ user_id: number; nominal: number; status: string; keterangan: string | null; referral_invites: number }>(
    'SELECT user_id, nominal, status, keterangan, referral_invites FROM penarikan WHERE id = $1',
    [id],
  )
  if (!p) return { msg: 'Data penarikan tidak ditemukan' }

  await tx(async (c) => {
    if (action === 'Ditolak' && p.status !== 'Ditolak') {
      if (p.keterangan === REFERRAL_KETERANGAN) {
        // Reward referral tidak memotong saldo: kembalikan kuota undangan agar user bisa tarik ulang
        await exec('UPDATE users SET referral_claimed_invites = GREATEST(referral_claimed_invites - $1, 0) WHERE id = $2', [p.referral_invites, p.user_id], c)
      } else {
        await exec('UPDATE users SET saldo = saldo + $1 WHERE id = $2', [p.nominal, p.user_id], c)
      }
    }
    await exec("UPDATE penarikan SET status = $1 WHERE id = $2", [action, id], c)
  })

  await sendPushSafely(() =>
    sendPushToUser(
      p.user_id,
      'Status Penarikan Diperbarui',
      `Penarikan saldo sebesar ${rupiah(p.nominal)} telah diperbarui menjadi: ${action}`,
      '/riwayat-penarikan',
    ),
  )

  revalidatePath('/admin')
  revalidatePath('/riwayat-penarikan')
  return done(`Penarikan berhasil diubah statusnya menjadi ${action}`)
       }

import { Pool, type PoolClient } from '@neondatabase/serverless'

const g = globalThis as unknown as { pool?: Pool }
const pool = (g.pool ??= createPool())

function createPool() {
  const p = new Pool({ connectionString: process.env.DATABASE_URL, idleTimeoutMillis: 10_000 })
  // Koneksi idle yang diputus server (mis. Neon menutup WebSocket) tidak boleh membuat halaman 500.
  // Tanpa handler ini, event 'error' pada pool dilempar sebagai "Unhandled error".
  p.on('error', (error) => console.error('Pool database error (diabaikan, koneksi diganti otomatis):', error))
  return p
}

type Runner = Pick<PoolClient, 'query'> | Pool

export async function query<T>(text: string, params: unknown[] = [], runner: Runner = pool): Promise<T[]> {
  const res = await runner.query(text, params)
  return res.rows as T[]
}

export async function one<T>(text: string, params: unknown[] = [], runner: Runner = pool): Promise<T | undefined> {
  return (await query<T>(text, params, runner))[0]
}

export async function exec(text: string, params: unknown[] = [], runner: Runner = pool): Promise<number> {
  const res = await runner.query(text, params)
  return res.rowCount ?? 0
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }
}

let setoranSchema: Promise<void> | undefined
let referralSchema: Promise<void> | undefined
let pushSchema: Promise<void> | undefined

// Perubahan struktur tabel (CREATE/ALTER ... IF NOT EXISTS) bisa bentrok kalau
// beberapa request menjalankannya bersamaan ("tuple concurrently updated").
// Semua perintahnya aman diulang, jadi kalau bentrok cukup tunggu sebentar lalu ulangi.
const TRANSIENT_DDL = new Set(['XX000', '40P01', '40001', '23505', '42P07', '42701', '55P03'])
async function runSchema(fn: () => Promise<void>, attempts = 5): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e: any) {
      const transient = TRANSIENT_DDL.has(e?.code) || /concurrently updated|deadlock/i.test(String(e?.message))
      if (!transient || i >= attempts) throw e
      await new Promise((r) => setTimeout(r, 150 * i + Math.random() * 150))
    }
  }
}

export const ensurePushSchema = () => {
  pushSchema ??= runSchema(async () => {
    await exec("CREATE TABLE IF NOT EXISTS push_subscriptions (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
    await exec('CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_id)')
  }).catch((e) => {
    pushSchema = undefined // jangan simpan kegagalan, request berikutnya coba lagi
    throw e
  })
  return pushSchema
}

export const ensureReferralSchema = () => {
  referralSchema ??= runSchema(async () => {
    await exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code TEXT")
    await exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by INTEGER")
    await exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS device_hash TEXT")
    await exec("CREATE TABLE IF NOT EXISTS account_history (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, event TEXT NOT NULL, device_hash TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())")
    await exec("CREATE UNIQUE INDEX IF NOT EXISTS users_device_hash_idx ON users(device_hash) WHERE device_hash IS NOT NULL")
    await exec("UPDATE users SET referral_code = 'ESAA' || id::text WHERE referral_code IS NULL")
    await exec("CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_idx ON users(referral_code) WHERE referral_code IS NOT NULL")
    await exec("CREATE TABLE IF NOT EXISTS referral_rewards (id SERIAL PRIMARY KEY, inviter_id INTEGER NOT NULL, invitee_id INTEGER NOT NULL UNIQUE, amount INTEGER NOT NULL DEFAULT 5000, created_at TIMESTAMPTZ NOT NULL DEFAULT now())")
    await exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT")
    await exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(lower(email)) WHERE email IS NOT NULL")
    await exec("CREATE TABLE IF NOT EXISTS email_verifications (email TEXT PRIMARY KEY, code TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL)")
    await exec("INSERT INTO settings(key, value) VALUES ('referral_reward', 15000), ('referral_threshold', 15), ('referral_min_active', 5), ('leaderboard_reward_1', 20000), ('leaderboard_reward_2', 15000), ('leaderboard_reward_3', 10000), ('leaderboard_threshold_1', 200), ('leaderboard_threshold_2', 150), ('leaderboard_threshold_3', 100) ON CONFLICT (key) DO NOTHING")
    await exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_claimed_invites INTEGER NOT NULL DEFAULT 0")
    await exec("ALTER TABLE penarikan ADD COLUMN IF NOT EXISTS keterangan TEXT")
    await exec("ALTER TABLE penarikan ADD COLUMN IF NOT EXISTS nama_pemilik TEXT")
    await exec("ALTER TABLE penarikan ADD COLUMN IF NOT EXISTS referral_invites INTEGER NOT NULL DEFAULT 0")
    await exec("CREATE TABLE IF NOT EXISTS leaderboard_claims (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, week_start DATE NOT NULL, rank INTEGER NOT NULL, amount INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id, week_start))")
  }).catch((e) => {
    referralSchema = undefined // jangan simpan kegagalan, request berikutnya coba lagi
    throw e
  })
  return referralSchema
}

export const ensureSetoranSchema = () => {
  setoranSchema ??= runSchema(async () => {
    await exec("ALTER TABLE setoran ADD COLUMN IF NOT EXISTS room TEXT NOT NULL DEFAULT 'good'")
    await exec("DO $$ BEGIN ALTER TABLE setoran DROP CONSTRAINT IF EXISTS setoran_status_check; ALTER TABLE setoran ADD CONSTRAINT setoran_status_check CHECK (status IN ('Menunggu','Dicek','Disetujui','Ditolak','Dikembalikan')); EXCEPTION WHEN duplicate_object THEN NULL; END $$")
    await exec(`CREATE TABLE IF NOT EXISTS setoran_status_history (id BIGSERIAL PRIMARY KEY, setoran_id INTEGER NOT NULL REFERENCES setoran(id) ON DELETE CASCADE, status TEXT NOT NULL, changed_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
    await exec(`CREATE INDEX IF NOT EXISTS setoran_status_history_setoran_idx ON setoran_status_history(setoran_id, changed_at, id)`)
    await exec(`CREATE OR REPLACE FUNCTION record_setoran_status_history() RETURNS TRIGGER LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          INSERT INTO setoran_status_history(setoran_id, status, changed_at) VALUES (NEW.id, NEW.status, NEW.created_at);
        ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
          INSERT INTO setoran_status_history(setoran_id, status, changed_at) VALUES (NEW.id, NEW.status, now());
        END IF;
        RETURN NEW;
      END;
    $$`)
    await exec("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'setoran_status_history_trigger' AND tgrelid = 'setoran'::regclass) THEN EXECUTE 'CREATE TRIGGER setoran_status_history_trigger AFTER INSERT OR UPDATE ON setoran FOR EACH ROW EXECUTE FUNCTION record_setoran_status_history()'; END IF; END $$")
    await exec(`INSERT INTO setoran_status_history(setoran_id, status, changed_at)
      SELECT s.id, 'Menunggu', s.created_at FROM setoran s
      WHERE NOT EXISTS (SELECT 1 FROM setoran_status_history h WHERE h.setoran_id = s.id AND h.status = 'Menunggu' AND h.changed_at = s.created_at)`)
    await exec(`INSERT INTO setoran_status_history(setoran_id, status, changed_at)
      SELECT s.id, s.status, s.processed_at FROM setoran s
      WHERE s.status <> 'Menunggu' AND s.processed_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM setoran_status_history h WHERE h.setoran_id = s.id AND h.status = s.status AND h.changed_at = s.processed_at)`)
    await exec("ALTER TABLE setoran ADD COLUMN IF NOT EXISTS checker_status TEXT")
    await exec("ALTER TABLE setoran ADD COLUMN IF NOT EXISTS allow_resubmit BOOLEAN NOT NULL DEFAULT FALSE")
    await exec('ALTER TABLE setoran ADD COLUMN IF NOT EXISTS deposit_amount INTEGER NOT NULL DEFAULT 0')
    await exec('ALTER TABLE setoran ADD COLUMN IF NOT EXISTS rate INTEGER NOT NULL DEFAULT 0')
    await exec('ALTER TABLE setoran ADD COLUMN IF NOT EXISTS credited_amount INTEGER NOT NULL DEFAULT 0')
    await exec("UPDATE setoran SET room = 'good' WHERE room IS NULL OR room = ''")
    await exec("ALTER TABLE sandi_opsi ADD COLUMN IF NOT EXISTS room TEXT NOT NULL DEFAULT 'good'")
    await exec("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid WHERE c.relname = 'sandi_opsi' AND i.indisprimary AND array_length(i.indkey, 1) = 2) THEN ALTER TABLE sandi_opsi DROP CONSTRAINT IF EXISTS sandi_opsi_pkey; ALTER TABLE sandi_opsi ADD CONSTRAINT sandi_opsi_pkey PRIMARY KEY (nama, room); END IF; END $$")
    await exec("CREATE TABLE IF NOT EXISTS generated_gmails (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, gmail TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())")
    await exec("CREATE INDEX IF NOT EXISTS generated_gmails_user_created_idx ON generated_gmails(user_id, created_at)")
    await exec("CREATE TABLE IF NOT EXISTS generated_gmail_usage (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, gmail TEXT NOT NULL UNIQUE, generated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
    await exec("CREATE INDEX IF NOT EXISTS generated_gmail_usage_user_date_idx ON generated_gmail_usage(user_id, generated_at)")
    await exec("INSERT INTO generated_gmail_usage(user_id, gmail, generated_at) SELECT user_id, gmail, created_at FROM generated_gmails ON CONFLICT (gmail) DO NOTHING")
    await exec("INSERT INTO settings(key, value) VALUES ('setoran_checker_good', 1), ('nokos_open', 1) ON CONFLICT (key) DO NOTHING")
    await exec("INSERT INTO settings(key, value) VALUES ('buka_good', 1), ('buka_captcha', 1), ('rate_captcha', 2000), ('generate_gmail_open', 1), ('generate_gmail_required', 0), ('generate_gmail_daily_limit', 0), ('generate_gmail_name_length', 6), ('generate_gmail_number_length', 3), ('setoran_room_generate', 1), ('setoran_room_bebas', 1) ON CONFLICT (key) DO NOTHING")
    await exec('UPDATE setoran SET deposit_amount = nominal WHERE deposit_amount = 0 AND nominal > 0')
    await exec('UPDATE setoran SET rate = nominal WHERE rate = 0 AND nominal > 0')
    await exec("UPDATE setoran SET credited_amount = CASE WHEN status = 'Disetujui' THEN nominal ELSE 0 END WHERE credited_amount = 0 AND nominal > 0")
    await exec(`
      CREATE TABLE IF NOT EXISTS setoran_batches (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sandi TEXT NOT NULL,
        room TEXT NOT NULL DEFAULT 'good',
        total_count INTEGER NOT NULL DEFAULT 0,
        checked_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')),
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        completed_at TIMESTAMPTZ
      )
    `)
    await exec(`CREATE INDEX IF NOT EXISTS setoran_batches_user_idx ON setoran_batches(user_id, created_at DESC)`)
    await exec(`CREATE INDEX IF NOT EXISTS setoran_batches_status_idx ON setoran_batches(status, id ASC)`)
    await exec(`
      CREATE TABLE IF NOT EXISTS setoran_batch_items (
        id SERIAL PRIMARY KEY,
        batch_id INTEGER NOT NULL REFERENCES setoran_batches(id) ON DELETE CASCADE,
        gmail TEXT NOT NULL,
        checker_status TEXT,
        outcome TEXT NOT NULL DEFAULT 'PENDING' CHECK (outcome IN ('PENDING', 'ACCEPTED', 'RETRYABLE', 'REJECTED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await exec(`CREATE INDEX IF NOT EXISTS setoran_batch_items_batch_idx ON setoran_batch_items(batch_id)`)
    await exec('ALTER TABLE setoran_batches ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ')
    await exec('ALTER TABLE setoran_batch_items ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0')
  }).catch((e) => {
    setoranSchema = undefined // jangan simpan kegagalan, request berikutnya coba lagi
    throw e
  })
  return setoranSchema
}

const setting = async (key: string) =>
  (await one<{ value: number }>('SELECT value FROM settings WHERE key = $1', [key]))?.value ?? 0

export const getRate = (room = 'good') => setting(room === 'captcha' ? 'rate_captcha' : 'rate')
export const getReferralSettings = async () => ({ reward: await setting('referral_reward'), threshold: await setting('referral_threshold'), minActive: await setting('referral_min_active') })
export const getLeaderboardSettings = async () => ({
  rewards: [await setting('leaderboard_reward_1'), await setting('leaderboard_reward_2'), await setting('leaderboard_reward_3')],
  thresholds: [await setting('leaderboard_threshold_1'), await setting('leaderboard_threshold_2'), await setting('leaderboard_threshold_3')],
})

export const getPreviousWeekLeaderboard = async (userId: number) => {
  const period = await one<{ week_start: string }>(`SELECT (
    (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
    - ((EXTRACT(DOW FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta'))::int + 6) % 7)
    - 7
  )::date::text AS week_start`)
  if (!period) return { weekStart: null, rows: [], alreadyClaimed: false }

  const rows = await query<{
    user_id: number
    username: string
    approved: number
    amount: number
    rank: number
  }>(`WITH scores AS (
    SELECT u.id AS user_id, u.username, COUNT(*)::int AS approved,
      COALESCE(SUM(CASE WHEN s.credited_amount > 0 THEN s.credited_amount ELSE s.nominal END), 0)::int AS amount
    FROM setoran s
    JOIN users u ON u.id = s.user_id
    WHERE s.status = 'Disetujui' AND u.role <> 'ADMIN'
      AND (s.processed_at AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
      AND (s.processed_at AT TIME ZONE 'Asia/Jakarta')::date < $1::date + INTERVAL '7 days'
    GROUP BY u.id, u.username
  ), ranked AS (
    SELECT *, ROW_NUMBER() OVER (ORDER BY approved DESC, amount DESC, username ASC, user_id ASC)::int AS rank
    FROM scores
  )
  SELECT user_id, username, approved, amount, rank
  FROM ranked
  WHERE rank <= 3
  ORDER BY rank`, [period.week_start])
  const claim = await one<{ id: number }>(
    'SELECT id FROM leaderboard_claims WHERE user_id = $1 AND week_start = $2::date',
    [userId, period.week_start],
  )

  return { weekStart: period.week_start, rows, alreadyClaimed: Boolean(claim) }
}
export const isRoomBuka = async (room: string) => (await setting(room === 'captcha' ? 'buka_captcha' : 'buka_good')) === 1
export const isSetoranBuka = () => isRoomBuka('good')

// Room di halaman /setoran (di bawah rules): "generate" = hanya Gmail hasil Generate Gmail akun sendiri,
// "bebas" = Gmail apa saja. Masing-masing bisa dibuka/ditutup admin. Default (belum pernah diatur) = dibuka.
export type SetoranMode = 'generate' | 'bebas'
export const SETORAN_MODE_KEY: Record<SetoranMode, string> = { generate: 'setoran_room_generate', bebas: 'setoran_room_bebas' }
export const SETORAN_MODE_LABEL: Record<SetoranMode, string> = { generate: 'Room Generate', bebas: 'Room Bebas' }
export const parseSetoranMode = (value: string): SetoranMode | null => (value === 'generate' || value === 'bebas' ? value : null)
export const isSetoranModeBuka = async (mode: SetoranMode) => {
  await ensureSetoranSchema()
  const row = await one<{ value: number }>('SELECT value FROM settings WHERE key = $1', [SETORAN_MODE_KEY[mode]])
  return (row?.value ?? 1) === 1
}
export const isNokosAktif = async () => {
  await ensureSetoranSchema()
  return (await setting('nokos_open')) === 1
}

export const isSetoranCheckerAktif = async () => {
  await ensureSetoranSchema()
  return (await setting('setoran_checker_good')) === 1
}
export const getGenerateSettings = async () => {
  await ensureSetoranSchema()
  const [rows, prefixSetting] = await Promise.all([
    query<{ key: string; value: number }>("SELECT key, value FROM settings WHERE key IN ('generate_gmail_open', 'generate_gmail_required', 'generate_gmail_daily_limit', 'generate_gmail_name_length', 'generate_gmail_number_length')"),
    one<{ value: string }>("SELECT value FROM app_content WHERE key = 'generate_gmail_prefix'"),
  ])
  const values = Object.fromEntries(rows.map((row) => [row.key, Number(row.value)]))
  return { open: values.generate_gmail_open !== 0, required: values.generate_gmail_required === 1, dailyLimit: values.generate_gmail_daily_limit || 0, nameLength: values.generate_gmail_name_length || 6, numberLength: values.generate_gmail_number_length || 3, prefix: prefixSetting?.value ?? '' }
}

export const getSandiList = async (room = 'good') => {
  await ensureSetoranSchema()
  return (await query<{ nama: string }>("SELECT DISTINCT trim(nama) AS nama FROM sandi_opsi WHERE room = $1 AND trim(nama) <> '' ORDER BY nama", [room])).map(
    (r) => r.nama,
  )
}

// Jumlah user terdaftar (tanpa admin). Dihitung langsung dari tabel users,
// jadi otomatis bertambah setiap ada akun baru tanpa polling.
export const getRegisteredUserCount = async () =>
  (await one<{ total: number }>("SELECT COUNT(*)::int AS total FROM users WHERE role <> 'ADMIN'"))?.total ?? 0

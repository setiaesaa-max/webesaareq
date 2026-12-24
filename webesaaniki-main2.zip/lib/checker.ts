'use server'

import { revalidatePath } from 'next/cache'
import { and, eq, gte, sql } from 'drizzle-orm'
import { db, pool } from '@/lib/nokos/db'
import { nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { ensureWallet, getSession, makeId } from '@/lib/nokos/server'
import { callChecker, normalizeCheckerStatus, type CheckerResult as RawCheckerResult } from '@/lib/gmail-checker'

export type CheckerResult = RawCheckerResult
export type CheckerHistoryRow = { id: string; createdAt: string; total: number; charged: number; results: CheckerResult[] }
export type CheckerRunResult =
  | { ok: true; results: CheckerResult[]; charged: number; balance: number }
  | { ok: false; error: string; balance?: number }

const PRICE_PER_EMAIL = 70
const MAX_EMAILS = 2000
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/

let historyReady: Promise<void> | undefined
const ensureHistorySchema = () => {
  historyReady ??= (async () => {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS checker_history (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, total INTEGER NOT NULL, charged BIGINT NOT NULL DEFAULT 0, results JSONB NOT NULL DEFAULT '[]'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    )
    await pool.query(`CREATE INDEX IF NOT EXISTS checker_history_user_created_idx ON checker_history (user_id, created_at)`)
  })().catch((error) => {
    historyReady = undefined
    throw error
  })
  return historyReady
}

async function requireSession() {
  const session = await getSession()
  if (!session) throw new Error('Silakan masuk terlebih dahulu.')
  await ensureWallet(session.user.id)
  return session.user.id
}

async function readBalance(userId: string) {
  const [wallet] = await db.select({ balance: nokosWallets.balance }).from(nokosWallets).where(eq(nokosWallets.userId, userId)).limit(1)
  return Number(wallet?.balance ?? 0)
}

export async function getCheckerBalance() {
  return readBalance(await requireSession())
}

async function adjustBalance(userId: string, delta: number) {
  await db.update(nokosWallets).set({ balance: sql`${nokosWallets.balance} + ${delta}`, updatedAt: new Date() }).where(eq(nokosWallets.userId, userId))
}

export async function runChecker(rawEmails: string[]): Promise<CheckerRunResult> {
  let userId: string
  try {
    userId = await requireSession()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Sesi tidak valid.' }
  }

  const emails = [...new Set((Array.isArray(rawEmails) ? rawEmails : []).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL_PATTERN.test(e)))]
  if (!emails.length) return { ok: false, error: 'Masukkan minimal satu email yang valid.' }
  if (emails.length > MAX_EMAILS) return { ok: false, error: `Maksimal ${MAX_EMAILS} email per pengecekan.` }

  const reserved = emails.length * PRICE_PER_EMAIL
  const reservation = await db
    .update(nokosWallets)
    .set({ balance: sql`${nokosWallets.balance} - ${reserved}`, updatedAt: new Date() })
    .where(and(eq(nokosWallets.userId, userId), gte(nokosWallets.balance, reserved)))
    .returning({ balance: nokosWallets.balance })
  if (!reservation.length) {
    return { ok: false, error: `Saldo tidak cukup. Dibutuhkan Rp${reserved.toLocaleString('id-ID')} untuk ${emails.length} email.`, balance: await readBalance(userId) }
  }

  let results: CheckerResult[]
  try {
    results = await callChecker(emails)
  } catch (error) {
    await adjustBalance(userId, reserved)
    return { ok: false, error: error instanceof Error ? error.message : 'Gagal menghubungi server checker.', balance: await readBalance(userId) }
  }

  const paidCount = results.filter((r) => r.status === 'login' || r.status === 'captcha').length
  const charged = Math.min(reserved, paidCount * PRICE_PER_EMAIL)
  const refund = reserved - charged
  if (refund > 0) await adjustBalance(userId, refund)

  await ensureHistorySchema()
  await pool.query(`INSERT INTO checker_history (id, user_id, total, charged, results) VALUES ($1, $2, $3, $4, $5)`, [makeId('chk'), userId, results.length, charged, JSON.stringify(results)])
  if (charged > 0) {
    await db.insert(nokosTransactions).values({ id: makeId('trx'), userId, type: 'purchase', amount: charged, note: `Gmail Checker: ${paidCount} login/captcha dari ${results.length} email` })
  }

  revalidatePath('/checker')
  return { ok: true, results, charged, balance: await readBalance(userId) }
}

export async function getCheckerHistory(): Promise<CheckerHistoryRow[]> {
  const userId = await requireSession()
  await ensureHistorySchema()
  const { rows } = await pool.query<{ id: string; created_at: Date; total: number; charged: string; results: CheckerResult[] }>(
    `SELECT id, created_at, total, charged, results FROM checker_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [userId],
  )
  return rows.map((r) => ({
    id: r.id,
    createdAt: new Date(r.created_at).toISOString(),
    total: Number(r.total),
    charged: Number(r.charged),
    results: Array.isArray(r.results)
      ? r.results.map((result) => ({ ...result, status: normalizeCheckerStatus(result.status) }))
      : [],
  }))
}

export type CheckerAdminPeriod = { key: string; label: string; checks: number; gmails: number; revenue: number; users: number }
export type CheckerAdminRow = { id: string; createdAt: string; username: string; total: number; login: number; captcha: number; failed: number; charged: number }
export type CheckerAdminTopUser = { username: string; checks: number; gmails: number; charged: number }
export type CheckerAdminData = {
  periods: CheckerAdminPeriod[]
  status: { login: number; captcha: number; failed: number; other: number }
  topUsers: CheckerAdminTopUser[]
  rows: CheckerAdminRow[]
}

const STATUS_SQL = `lower(trim(e->>'status'))`
const COUNT_STATUS = (cond: string) => `(SELECT COUNT(*) FROM jsonb_array_elements(h.results) e WHERE ${cond})::int`
const IS_LOGIN = `${STATUS_SQL} = 'login'`
const IS_CAPTCHA = `${STATUS_SQL} = 'captcha'`
const IS_FAILED = `(${STATUS_SQL} IN ('failed', 'error', 'system_error') OR ${STATUS_SQL} LIKE '%error%')`

export async function getCheckerAdminData(): Promise<CheckerAdminData> {
  const session = await getSession()
  if (!session?.user.admin) throw new Error('Hanya admin yang bisa melihat data ini.')
  await ensureHistorySchema()

  const periodsQuery = pool.query<{ key: string; checks: number; gmails: string; revenue: string; users: number }>(
    `WITH d AS (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS today)
     SELECT p.key,
       COUNT(h.id)::int AS checks,
       COALESCE(SUM(h.total), 0)::bigint AS gmails,
       COALESCE(SUM(h.charged), 0)::bigint AS revenue,
       COUNT(DISTINCT h.user_id)::int AS users
     FROM d
     CROSS JOIN (VALUES ('today', 1), ('week', 2), ('month', 3), ('all', 4)) AS p(key, ord)
     LEFT JOIN checker_history h ON
       CASE p.key
         WHEN 'today' THEN (h.created_at AT TIME ZONE 'Asia/Jakarta')::date = d.today
         WHEN 'week' THEN (h.created_at AT TIME ZONE 'Asia/Jakarta')::date > d.today - 7
         WHEN 'month' THEN date_trunc('month', h.created_at AT TIME ZONE 'Asia/Jakarta') = date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')
         ELSE TRUE
       END
     GROUP BY p.key, p.ord
     ORDER BY p.ord`,
  )
  const statusQuery = pool.query<{ login: string; captcha: string; failed: string; total: string }>(
    `SELECT COALESCE(SUM(${COUNT_STATUS(IS_LOGIN)}), 0)::bigint AS login,
            COALESCE(SUM(${COUNT_STATUS(IS_CAPTCHA)}), 0)::bigint AS captcha,
            COALESCE(SUM(${COUNT_STATUS(IS_FAILED)}), 0)::bigint AS failed,
            COALESCE(SUM(h.total), 0)::bigint AS total
     FROM checker_history h`,
  )
  const topQuery = pool.query<{ username: string | null; user_id: string; checks: number; gmails: string; charged: string }>(
    `SELECT h.user_id, u.username, COUNT(*)::int AS checks, SUM(h.total)::bigint AS gmails, SUM(h.charged)::bigint AS charged
     FROM checker_history h LEFT JOIN users u ON u.id::text = h.user_id
     WHERE date_trunc('month', h.created_at AT TIME ZONE 'Asia/Jakarta') = date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')
     GROUP BY h.user_id, u.username
     ORDER BY charged DESC, gmails DESC
     LIMIT 5`,
  )
  const rowsQuery = pool.query<{ id: string; created_at: Date; username: string | null; user_id: string; total: number; login: number; captcha: number; failed: number; charged: string }>(
    `SELECT h.id, h.created_at, h.user_id, u.username, h.total, h.charged,
            ${COUNT_STATUS(IS_LOGIN)} AS login, ${COUNT_STATUS(IS_CAPTCHA)} AS captcha, ${COUNT_STATUS(IS_FAILED)} AS failed
     FROM checker_history h LEFT JOIN users u ON u.id::text = h.user_id
     ORDER BY h.created_at DESC
     LIMIT 100`,
  )

  const [periods, status, top, rows] = await Promise.all([periodsQuery, statusQuery, topQuery, rowsQuery])
  const labels: Record<string, string> = { today: 'Hari ini', week: '7 hari', month: 'Bulan ini', all: 'Semua' }
  const s = status.rows[0]
  const login = Number(s?.login ?? 0), captcha = Number(s?.captcha ?? 0), failed = Number(s?.failed ?? 0)

  return {
    periods: periods.rows.map((p) => ({ key: p.key, label: labels[p.key] ?? p.key, checks: Number(p.checks), gmails: Number(p.gmails), revenue: Number(p.revenue), users: Number(p.users) })),
    status: { login, captcha, failed, other: Math.max(Number(s?.total ?? 0) - login - captcha - failed, 0) },
    topUsers: top.rows.map((t) => ({ username: t.username ?? `#${t.user_id}`, checks: Number(t.checks), gmails: Number(t.gmails), charged: Number(t.charged) })),
    rows: rows.rows.map((r) => ({
      id: r.id,
      createdAt: new Date(r.created_at).toISOString(),
      username: r.username ?? `#${r.user_id}`,
      total: Number(r.total),
      login: Number(r.login),
      captcha: Number(r.captcha),
      failed: Number(r.failed),
      charged: Number(r.charged),
    })),
  }
}

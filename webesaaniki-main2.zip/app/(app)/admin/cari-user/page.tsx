import Link from 'next/link'
import { BadgeCheck, Clock, Search, UserRound, Users } from 'lucide-react'
import { CopyPendingGmail } from '@/components/admin/copy-pending-gmail'
import { Button } from '@/components/ui/button'
import { Card, PageTitle, StatusBadge } from '@/components/ui-kit'
import { requireAdmin } from '@/lib/auth'
import { ensureReferralSchema, ensureSetoranSchema, one, query } from '@/lib/db'
import { inputCls, rupiah, tanggal } from '@/lib/format'

type UserRow = { id: number; username: string; role: string; saldo: number; email: string | null; referral_code: string | null; created_at: string }
type SetoranStats = { total: number; menunggu: number; dicek: number; disetujui: number; ditolak: number; dikembalikan: number; good: number; captcha: number; earned: number; last_at: string | null }
type WithdrawStats = { total: number; pending: number; pending_amount: number; approved: number; approved_amount: number }

const n = (v: number) => (v ?? 0).toLocaleString('id-ID')
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="font-display mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  await Promise.all([ensureSetoranSchema(), ensureReferralSchema()])
  const q = ((await searchParams).q ?? '').trim().slice(0, 100)

  let matches: UserRow[] = []
  if (q) {
    matches = await query<UserRow>(
      `SELECT id, username, role, saldo, email, referral_code, created_at FROM users
       WHERE username ILIKE $1 ESCAPE '\\' OR email ILIKE $1 ESCAPE '\\'
       ORDER BY (lower(username) = lower($2)) DESC, username LIMIT 20`,
      [`%${escapeLike(q)}%`, q],
    )
  }
  const exact = matches.find((u) => u.username.toLowerCase() === q.toLowerCase())
  const user = exact ?? (matches.length === 1 ? matches[0] : undefined)

  let setoran: SetoranStats | undefined
  let withdraw: WithdrawStats | undefined
  let invites = 0
  let pending: { gmail: string }[] = []
  if (user) {
    ;[setoran, withdraw, pending] = await Promise.all([
      one<SetoranStats>(
        `SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'Menunggu')::int AS menunggu,
          COUNT(*) FILTER (WHERE status = 'Dicek')::int AS dicek,
          COUNT(*) FILTER (WHERE status = 'Disetujui')::int AS disetujui,
          COUNT(*) FILTER (WHERE status = 'Ditolak')::int AS ditolak,
          COUNT(*) FILTER (WHERE status = 'Dikembalikan')::int AS dikembalikan,
          COUNT(*) FILTER (WHERE COALESCE(room, 'good') = 'good')::int AS good,
          COUNT(*) FILTER (WHERE room = 'captcha')::int AS captcha,
          COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN CASE WHEN credited_amount > 0 THEN credited_amount ELSE nominal END ELSE 0 END), 0)::double precision AS earned,
          MAX(created_at) AS last_at
        FROM setoran WHERE user_id = $1`,
        [user.id],
      ) as Promise<SetoranStats>,
      one<WithdrawStats>(
        `SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status IN ('Menunggu','Diproses'))::int AS pending,
          COALESCE(SUM(nominal) FILTER (WHERE status IN ('Menunggu','Diproses')), 0)::double precision AS pending_amount,
          COUNT(*) FILTER (WHERE status = 'Disetujui')::int AS approved,
          COALESCE(SUM(nominal) FILTER (WHERE status = 'Disetujui'), 0)::double precision AS approved_amount
        FROM penarikan WHERE user_id = $1`,
        [user.id],
      ) as Promise<WithdrawStats>,
      query<{ gmail: string }>("SELECT gmail FROM setoran WHERE user_id = $1 AND status = 'Menunggu' ORDER BY id", [user.id]),
    ])
    invites = (await one<{ total: number }>('SELECT COUNT(*)::int AS total FROM users WHERE referred_by = $1', [user.id]))?.total ?? 0
  }

  return (
    <>
      <PageTitle sub="Cari username untuk melihat profil dan statistik user">Cari User</PageTitle>

      <Card title="Pencarian user" icon={<Search />}>
        <form method="get" className="flex flex-col gap-3 sm:flex-row">
          <input
            name="q"
            type="search"
            defaultValue={q}
            required
            maxLength={100}
            autoComplete="off"
            placeholder="Ketik username atau email..."
            aria-label="Username atau email"
            className={inputCls}
          />
          <Button type="submit" size="lg" className="sm:shrink-0">
            <Search data-icon="inline-start" /> Cari
          </Button>
        </form>
      </Card>

      {q && !matches.length && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Tidak ada user yang cocok dengan “{q}”.</p>
      )}

      {!user && matches.length > 1 && (
        <Card title={`${matches.length} user ditemukan`} icon={<Users />}>
          <ul className="flex flex-col gap-2">
            {matches.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/cari-user?q=${encodeURIComponent(u.username)}`} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3 transition-colors hover:border-primary/40">
                  <span className="font-medium">{u.username}</span>
                  <span className="text-xs text-muted-foreground">{u.email ?? 'tanpa email'} · {rupiah(u.saldo)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {user && setoran && withdraw && (
        <>
          <Card title={user.username} icon={<UserRound />} action={<span className="rounded-full bg-white/5 px-3 py-1 text-xs ring-1 ring-white/10">{user.role}</span>}>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-muted-foreground">ID User</dt><dd className="font-medium">#{user.id}</dd></div>
              <div><dt className="text-muted-foreground">Email terverifikasi</dt><dd className="font-medium break-all">{user.email ?? '-'}</dd></div>
              <div><dt className="text-muted-foreground">Kode referral</dt><dd className="font-medium">{user.referral_code ?? '-'}</dd></div>
              <div><dt className="text-muted-foreground">Bergabung</dt><dd className="font-medium">{tanggal(user.created_at)}</dd></div>
            </dl>
          </Card>

          <section aria-label="Statistik user" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Saldo saat ini" value={rupiah(user.saldo)} />
            <Stat label="Total pendapatan setoran" value={rupiah(setoran.earned)} hint={`${n(setoran.disetujui)} setoran disetujui`} />
            <Stat label="Total setoran" value={n(setoran.total)} hint={`Good ${n(setoran.good)} · Captcha ${n(setoran.captcha)}`} />
            <Stat label="Setoran terakhir" value={setoran.last_at ? tanggal(setoran.last_at) : '-'} />
            <Stat label="Penarikan disetujui" value={rupiah(withdraw.approved_amount)} hint={`${n(withdraw.approved)} permintaan`} />
            <Stat label="Penarikan menunggu" value={rupiah(withdraw.pending_amount)} hint={`${n(withdraw.pending)} permintaan`} />
            <Stat label="Total pengajuan tarik" value={n(withdraw.total)} />
            <Stat label="Undangan referral" value={n(invites)} />
          </section>

          <Card title="Rincian status setoran" icon={<BadgeCheck />}>
            <div className="flex flex-wrap gap-3">
              {([['Menunggu', setoran.menunggu], ['Dicek', setoran.dicek], ['Disetujui', setoran.disetujui], ['Ditolak', setoran.ditolak], ['Dikembalikan', setoran.dikembalikan]] as const).map(([s, c]) => (
                <div key={s} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <StatusBadge status={s} /> <span className="font-semibold">{n(c)}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Gmail setoran menunggu" icon={<Clock />}>
            <p className="text-sm text-muted-foreground">
              {pending.length ? `${n(pending.length)} Gmail milik ${user.username} berstatus Menunggu.` : `Tidak ada setoran berstatus Menunggu untuk ${user.username}.`}
            </p>
            <CopyPendingGmail gmails={pending.map((p) => p.gmail)} />
            {!!pending.length && (
              <pre className="max-h-64 overflow-auto rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">{pending.map((p) => p.gmail).join('\n')}</pre>
            )}
          </Card>
        </>
      )}
    </>
  )
}

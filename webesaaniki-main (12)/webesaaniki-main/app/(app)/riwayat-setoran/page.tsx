import Link from 'next/link'
import { CopyGmailButton } from '@/components/copy-button'
import FilterBar from '@/components/filter-bar'
import { PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { ensureSetoranSchema, query } from '@/lib/db'
import { rupiah, tanggal } from '@/lib/format'
import { labelStatusSetoran } from '@/lib/setoran-status'

type Row = { id: number; gmail: string; created_at: string; processed_at: string | null; status: string; nominal: number; rate: number; room: string }
type StatusCount = { status: string; count: number }

function StatusPill({ status }: { status: string }) {
  const style =
    status === 'Disetujui'
      ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
      : status === 'Dicek'
        ? 'bg-sky-500/15 text-sky-300 ring-sky-400/30'
        : status === 'Menunggu'
          ? 'bg-amber-400/10 text-amber-300 ring-amber-400/30'
          : status === 'Dikembalikan'
            ? 'bg-slate-400/10 text-slate-300 ring-slate-400/30'
            : 'bg-rose-400/10 text-rose-300 ring-rose-400/30'

  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold leading-none ring-1 ring-inset ${style}`}>
      {status === 'Disetujui' && <span aria-hidden="true">✓</span>}
      {labelStatusSetoran(status)}
    </span>
  )
}

export default async function Page({ searchParams }: { searchParams: Promise<{ tanggal?: string, status?: string, room?: string, from?: string, to?: string, q?: string }> }) {
  const user = await requireUser()
  await ensureSetoranSchema()
  const sp = await searchParams
  const fTanggal = sp.tanggal || 'semua'
  const fStatus = sp.status || 'semua'
  const fRoom = sp.room || 'semua'
  const fFrom = sp.from || ''
  const fTo = sp.to || ''
  const q = sp.q?.trim() || ''

  const commonConditions: string[] = ['user_id = $1']
  const commonValues: unknown[] = [user.id]
  let commonIndex = 2

  if (fRoom !== 'semua') { commonConditions.push(`COALESCE(room, 'good') = $${commonIndex++}`); commonValues.push(fRoom) }
  if (fTanggal === 'hari_ini') commonConditions.push(`DATE(created_at) = CURRENT_DATE`)
  if (fTanggal === 'kemarin') commonConditions.push(`DATE(created_at) = CURRENT_DATE - INTERVAL '1 day'`)
  if (fTanggal === '7_hari') commonConditions.push(`created_at >= NOW() - INTERVAL '7 days'`)
  if (fTanggal === '30_hari') commonConditions.push(`created_at >= NOW() - INTERVAL '30 days'`)
  if (fTanggal === 'custom' && fFrom) { commonConditions.push(`DATE(created_at) >= $${commonIndex++}`); commonValues.push(fFrom) }
  if (fTanggal === 'custom' && fTo) { commonConditions.push(`DATE(created_at) <= $${commonIndex++}`); commonValues.push(fTo) }
  if (q) { commonConditions.push(`gmail ILIKE $${commonIndex++}`); commonValues.push(`%${q}%`) }

  const conditions = [...commonConditions]
  const values = [...commonValues]
  if (fStatus !== 'semua') { conditions.push(`status = $${commonIndex}`); values.push(fStatus) }

  const [rows, statusRows] = await Promise.all([
    query<Row>(
      `SELECT id, gmail, created_at, processed_at, status, nominal, rate, COALESCE(room, 'good') AS room FROM setoran WHERE ${conditions.join(' AND ')} ORDER BY id DESC`,
      values,
    ),
    query<StatusCount>(
      `SELECT status, COUNT(*)::int AS count FROM setoran WHERE ${commonConditions.join(' AND ')} GROUP BY status`,
      commonValues,
    ),
  ])
  const counts = Object.fromEntries(statusRows.map((row) => [row.status, row.count]))

  return (
    <>
      <PageTitle action={<CopyGmailButton hideFilters rows={rows.map((r) => ({ gmail: r.gmail, createdAt: r.created_at, status: r.status, room: r.room }))} />}>Riwayat Setoran</PageTitle>

      <section className="glass flex flex-col gap-4 rounded-3xl p-3 sm:p-6">
        <FilterBar current={{ tanggal: fTanggal, status: fStatus, room: fRoom, from: fFrom, to: fTo, q }} counts={counts} />

        <h2 className="mb-3 mt-1 text-sm font-semibold text-muted-foreground">
          {fStatus === 'semua' ? 'Semua setoran' : labelStatusSetoran(fStatus)} ({rows.length})
        </h2>
        <div className="flex flex-col gap-3">
          {rows.length === 0 && (
            <div className="rounded-3xl border border-white/10 bg-card/40 p-8 text-center">
              <p className="font-semibold text-foreground">Belum ada setoran</p>
              <p className="mt-1 text-sm text-muted-foreground">Coba ubah pencarian atau filternya.</p>
            </div>
          )}

          {rows.map((r) => (
            <article
              key={r.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.07] bg-card/40 px-4 py-4 sm:flex-row sm:items-center sm:px-5"
            >
              <div className="min-w-0 flex-1">
                <p className="break-all font-mono text-[14px] font-medium leading-relaxed tracking-tight text-foreground">{r.gmail}</p>
                <p className="mt-1 text-xs text-muted-foreground">Stor: {tanggal(r.created_at)} WIB</p>
                {r.status !== 'Menunggu' && r.processed_at && <p className="mt-0.5 text-xs text-muted-foreground">Status diperbarui: {tanggal(r.processed_at)} WIB</p>}
                <p className="mt-1 text-xs font-medium text-muted-foreground">{r.room === 'captcha' ? 'Captcha' : 'Good'} <span className="mx-1 text-white/20">·</span> {rupiah(r.rate)}</p>
              </div>
              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                <StatusPill status={r.status} />
                <Link
                  href={`/riwayat-setoran/${r.id}`}
                  className="inline-flex min-h-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={`Lihat proses setoran ${r.gmail}`}
                >
                  Lihat proses
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}

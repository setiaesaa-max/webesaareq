import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Check, Clock3, RotateCcw, X } from 'lucide-react'
import { requireUser } from '@/lib/auth'
import { ensureSetoranSchema, query } from '@/lib/db'
import { rupiah, tanggal } from '@/lib/format'
import { labelStatusSetoran } from '@/lib/setoran-status'

type Deposit = {
  id: number
  gmail: string
  created_at: string
  processed_at: string | null
  status: string
  nominal: number
  rate: number
  credited_amount: number
  room: string
}

type StatusEvent = { status: string; changed_at: string | null }
type TimelineEvent = { title: string; description: string; changedAt: string | null; status: string | null }

const descriptions: Record<string, (deposit: Deposit) => string> = {
  Menunggu: () => 'Gmail menunggu untuk diproses.',
  Dicek: () => 'Gmail sedang diverifikasi manual.',
  Disetujui: (deposit) => `Saldo ${rupiah(deposit.credited_amount || deposit.rate)} sudah ditambahkan.`,
  Ditolak: () => 'Setoran tidak disetujui. Hubungi admin jika perlu bantuan.',
  Dikembalikan: () => 'Setoran telah dikembalikan.',
}

const currentColors: Record<string, string> = {
  Menunggu: 'bg-amber-500 text-white ring-amber-200',
  Dicek: 'bg-sky-600 text-white ring-sky-200',
  Disetujui: 'bg-emerald-600 text-white ring-emerald-200',
  Ditolak: 'bg-rose-600 text-white ring-rose-200',
  Dikembalikan: 'bg-slate-500 text-white ring-slate-200',
}

function EventIcon({ status, isCurrent }: { status: string | null; isCurrent: boolean }) {
  if (!isCurrent || status === 'Disetujui' || status === null) return <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
  if (status === 'Ditolak') return <X className="size-5" strokeWidth={2.5} aria-hidden="true" />
  if (status === 'Dikembalikan') return <RotateCcw className="size-5" strokeWidth={2.5} aria-hidden="true" />
  return <Clock3 className="size-5" strokeWidth={2.5} aria-hidden="true" />
}

export default async function DepositDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  await ensureSetoranSchema()
  const { id: rawId } = await params
  const id = Number(rawId)
  if (!Number.isSafeInteger(id) || id < 1) notFound()

  const deposit = await query<Deposit>(
    `SELECT id, gmail, created_at, processed_at, status, nominal, rate, credited_amount, COALESCE(room, 'good') AS room
     FROM setoran WHERE id = $1 AND user_id = $2 LIMIT 1`,
    [id, user.id],
  ).then((rows) => rows[0])
  if (!deposit) notFound()

  const statusEvents = await query<StatusEvent>(
    `SELECT status, changed_at FROM setoran_status_history WHERE setoran_id = $1 ORDER BY changed_at ASC, id ASC`,
    [deposit.id],
  )

  const latestEvent = statusEvents[statusEvents.length - 1]
  const completeStatusEvents = latestEvent?.status === deposit.status
    ? statusEvents.map((event, index) =>
        index === statusEvents.length - 1 && deposit.processed_at
          ? { ...event, changed_at: deposit.processed_at }
          : event,
      )
    : [...statusEvents, { status: deposit.status, changed_at: deposit.processed_at }]
  const timeline: TimelineEvent[] = [
    {
      title: 'Storan dikirim',
      description: 'Gmail berhasil dikirim ke sistem.',
      changedAt: deposit.created_at,
      status: null,
    },
    ...completeStatusEvents.map((event) => ({
      title: labelStatusSetoran(event.status),
      description: descriptions[event.status]?.(deposit) ?? 'Status setoran diperbarui.',
      changedAt: event.changed_at,
      status: event.status,
    })),
  ]

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-3 shadow-[0_24px_80px_rgba(0,0,0,0.28)] sm:p-5">
        <Link
          href="/riwayat-setoran"
          className="mb-4 inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali
        </Link>

        <div className="flex flex-col gap-3">
          <section aria-labelledby="timeline-title" className="order-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-foreground shadow-lg backdrop-blur sm:p-5">
            <h1 id="timeline-title" className="text-lg font-semibold tracking-tight sm:text-xl">Timeline Setoran</h1>
            <ol className="mt-5 flex flex-col gap-4">
              {timeline.map((event, index) => {
                const isCurrent = index === timeline.length - 1
                const iconColor = isCurrent
                  ? currentColors[event.status ?? ''] ?? 'bg-emerald-600 text-white ring-emerald-200'
                  : 'bg-emerald-600 text-white ring-emerald-200'

                return (
                  <li key={`${event.status ?? 'sent'}-${event.changedAt}-${index}`} className="relative flex gap-3">
                    {index < timeline.length - 1 && <span aria-hidden="true" className="absolute top-9 bottom-0 left-[17px] w-px bg-white/15" />}
                    <span className={`relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-2 ring-offset-2 ring-offset-slate-950 ${iconColor}`}>
                      <EventIcon status={event.status} isCurrent={isCurrent} />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <h2 className="text-sm font-semibold leading-tight sm:text-base">{event.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">{event.description}</p>
                      <p className="mt-1 text-[11px] font-medium text-muted-foreground/80">{event.changedAt ? `${tanggal(event.changedAt)} WIB` : 'Waktu perubahan belum tercatat'}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <section aria-label="Informasi setoran" className="order-1 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-foreground shadow-lg backdrop-blur sm:p-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Gmail</p>
            <p className="mt-1.5 break-all font-mono text-sm font-medium tracking-tight sm:text-base">{deposit.gmail}</p>

            <div className="mt-4 rounded-xl border border-white/5 bg-white/[0.04] p-3">
              <p className="text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">Tanggal stor</p>
              <p className="mt-1 text-sm font-medium text-foreground">{tanggal(deposit.created_at)} WIB</p>
            </div>
          </section>

        </div>
      </div>
    </div>
  )
}

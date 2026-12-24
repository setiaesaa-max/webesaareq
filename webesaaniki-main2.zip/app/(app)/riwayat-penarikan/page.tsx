import { PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { ensureReferralSchema, query } from '@/lib/db'
import { rupiah, tanggal } from '@/lib/format'

type Row = { created_at: string; metode: string; tujuan: string; nominal: number; status: string; keterangan: string | null }

function StatusPill({ status }: { status: string }) {
  const style =
    status === 'Disetujui'
      ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/20'
      : status === 'Menunggu' || status === 'Diproses'
        ? 'bg-yellow-500/10 text-yellow-300 ring-yellow-500/20'
        : status === 'Dikembalikan'
          ? 'bg-zinc-500/10 text-zinc-300 ring-zinc-500/20'
          : 'bg-red-500/10 text-red-300 ring-red-500/20'

  const dot =
    status === 'Disetujui'
      ? 'bg-emerald-400'
      : status === 'Menunggu' || status === 'Diproses'
        ? 'bg-yellow-400'
        : status === 'Dikembalikan'
          ? 'bg-zinc-400'
          : 'bg-red-400'

  return (
    <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold leading-none ring-1 ring-inset ${style}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  )
}

export default async function Page() {
  const user = await requireUser()
  await ensureReferralSchema()
  const rows = await query<Row>(
    'SELECT created_at, metode, tujuan, nominal, status, keterangan FROM penarikan WHERE user_id = $1 ORDER BY id DESC',
    [user.id],
  )

  return (
    <>
      <PageTitle>Riwayat Penarikan</PageTitle>

      <div className="flex flex-col gap-1.5">
        {rows.length === 0 && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center">
            <p className="text-[12px] font-medium">Belum ada penarikan</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Penarikan kamu bakal muncul di sini.</p>
          </div>
        )}

        {rows.map((r, i) => (
          <div
            key={`${r.tujuan}-${r.created_at}-${i}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5"
          >
            {/* Kiri: Metode + Tujuan + Tanggal */}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold leading-tight tracking-tight text-white">
                {r.keterangan ?? r.metode} <span className="font-normal text-zinc-400">• {r.keterangan ? `${r.metode} ${r.tujuan}` : r.tujuan}</span>
              </p>
              <p className="mt-0.5 truncate text-[10.5px] leading-tight text-zinc-400">
                {tanggal(r.created_at).replace('2026, ', '')}
              </p>
            </div>

            {/* Kanan: Nominal + Status, selalu rata */}
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="text-[12px] font-bold leading-none">{rupiah(r.nominal)}</p>
              <StatusPill status={r.status} />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

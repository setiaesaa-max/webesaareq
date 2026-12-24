import { ActionForm, SubmitButton } from '@/components/action-form'
import { PageTitle } from '@/components/ui-kit'
import { prosesPenarikan } from '@/lib/actions'
import { requireAdmin } from '@/lib/auth'
import { ensureReferralSchema, query } from '@/lib/db'
import { getPayoutAccountsMany } from '@/lib/payout-accounts'
import { rupiah, tanggal } from '@/lib/format'

type Row = { id: number; user_id: number; username: string; metode: string; tujuan: string; nominal: number; created_at: string; status: string; keterangan: string | null; nama_pemilik: string | null }
type WithdrawalRow = Row & { namaPemilik: string }

function StatusPill({ status }: { status: string }) {
  const style =
    status === 'Disetujui' ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/20'
    : status === 'Diproses' ? 'bg-blue-500/10 text-blue-300 ring-blue-500/20'
    : status === 'Menunggu' ? 'bg-yellow-500/10 text-yellow-300 ring-yellow-500/20'
    : 'bg-red-500/10 text-red-300 ring-red-500/20'
  const dot =
    status === 'Disetujui' ? 'bg-emerald-400'
    : status === 'Diproses' ? 'bg-blue-400'
    : status === 'Menunggu' ? 'bg-yellow-400'
    : 'bg-red-400'
  return (
    <span className={`mt-1 flex shrink-0 items-center justify-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold leading-none ring-1 ring-inset ${style}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />{status}
    </span>
  )
}

export default async function Page() {
  await requireAdmin()
  await ensureReferralSchema()
  const rows = await query<Row>(
    'SELECT p.id, p.user_id, u.username, p.metode, p.tujuan, p.nominal, p.created_at, p.status, p.keterangan, p.nama_pemilik FROM penarikan p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC',
  )
  const userIds = [...new Set(rows.map((row) => row.user_id))]
  const payoutByUser = await getPayoutAccountsMany(userIds)
  const withdrawalRows: WithdrawalRow[] = rows.map((row) => {
    const payout = payoutByUser.get(row.user_id)
    const account = row.metode === 'DANA' ? payout?.DANA : payout?.SeaBank
    return { ...row, namaPemilik: row.nama_pemilik || account?.name || '' }
  })

  return (
    <>
      <PageTitle>Admin Penarikan</PageTitle>

      <div className="flex flex-col gap-3">
        {rows.length === 0 && (
          <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-center text-sm text-muted-foreground">
            Belum ada penarikan.
          </p>
        )}

        {withdrawalRows.map((r) => {
          const aktif = r.status === 'Menunggu' || r.status === 'Diproses'
          return (
            <div key={r.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold">{r.username}</p>
                  <p className="mt-0.5 text-xs">
                    Keterangan:{' '}
                    {r.keterangan ? (
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 font-semibold text-primary">{r.keterangan}</span>
                    ) : (
                      <span className="text-muted-foreground">Penarikan saldo</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {r.metode} • {r.tujuan}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">Pemilik: {r.namaPemilik || 'Belum diatur'}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{tanggal(r.created_at)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end text-right">
                  <p className="font-bold">{rupiah(r.nominal)}</p>
                  <StatusPill status={r.status} />
                </div>
              </div>

              {aktif && (
                // PERBAIKAN 1: ActionForm jangan flex, biar toast ga 1 baris sama tombol
                <ActionForm action={prosesPenarikan} className="mt-3 block">
                  <input type="hidden" name="id" value={r.id} />
                  {/* Tombol dibungkus div flex sendiri, dikunci biar ga ngecil */}
                  <div className="flex gap-2">
                    {r.status === 'Menunggu' && (
                      <SubmitButton name="aksi" value="Diproses" size="sm" variant="outline" className="min-w-0 flex-1 shrink-0 whitespace-nowrap">
                        Proses
                      </SubmitButton>
                    )}
                    <SubmitButton name="aksi" value="Disetujui" size="sm" className="min-w-0 flex-1 shrink-0 whitespace-nowrap bg-emerald-700 text-white hover:bg-emerald-800">
                      Setujui
                    </SubmitButton>
                    <SubmitButton name="aksi" value="Ditolak" size="sm" variant="destructive" className="min-w-0 flex-1 shrink-0 whitespace-nowrap">
                      Tolak
                    </SubmitButton>
                  </div>
                  {/* Toast "Penarikan diperbarui" dari ActionForm otomatis jatuh ke bawah sini, kecil, ga motong tombol */}
                </ActionForm>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

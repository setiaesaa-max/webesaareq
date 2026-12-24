import { ActionForm, SubmitButton } from '@/components/action-form'
import { DataTable, StatusBadge } from '@/components/ui-kit'
import { prosesGmail } from '@/lib/actions'
import { rupiah, tanggal } from '@/lib/format'

type DepositHistoryRow = {
  gmail: string
  sandi: string
  username: string
  created_at: string
  status: string
  nominal: number
  rate: number
  room: string
}

function DepositActions({ row }: { row: DepositHistoryRow }) {
  if (row.status !== 'Menunggu' && row.status !== 'Dicek') return <span className="text-xs text-muted-foreground">—</span>

  return (
    <ActionForm action={prosesGmail} className="flex flex-wrap gap-1">
      <input type="hidden" name="gmail" value={row.gmail} />
      {row.status === 'Menunggu' && (
        <SubmitButton name="aksi" value="dicek" size="sm" className="bg-sky-600 text-white hover:bg-sky-700">
          Dicek
        </SubmitButton>
      )}
      <SubmitButton name="aksi" value="setujui" size="sm" className="bg-emerald-700 text-white hover:bg-emerald-800">
        Setujui
      </SubmitButton>
      <SubmitButton name="aksi" value="tolak" size="sm" variant="destructive">
        Tolak
      </SubmitButton>
    </ActionForm>
  )
}

export function SetoranHistory({ rows }: { rows: DepositHistoryRow[] }) {
  const tableRows = rows.map((row) => [
    row.gmail,
    row.sandi,
    row.username,
    row.room === 'captcha' ? 'Gmail Captcha' : 'Gmail Good',
    rupiah(row.rate),
    tanggal(row.created_at),
    <StatusBadge key="status" status={row.status} />,
    rupiah(row.nominal),
    <DepositActions key="actions" row={row} />,
  ])

  return (
    <>
      <div className="flex flex-col gap-2 sm:hidden">
        {rows.length ? rows.map((row) => (
          <article key={`${row.gmail}-${row.created_at}`} className="glass min-w-0 rounded-xl border border-white/5 p-3">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold leading-5">{row.gmail}</p>
                <p className="mt-0.5 break-all text-xs text-muted-foreground">{row.username}</p>
              </div>
              <div className="shrink-0"><StatusBadge status={row.status} /></div>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/5 pt-2 text-xs">
              <div className="min-w-0"><dt className="text-muted-foreground">Password</dt><dd className="break-all">{row.sandi}</dd></div>
              <div><dt className="text-muted-foreground">Room</dt><dd>{row.room === 'captcha' ? 'Captcha' : 'Good'}</dd></div>
              <div><dt className="text-muted-foreground">Rate</dt><dd>{rupiah(row.rate)}</dd></div>
              <div><dt className="text-muted-foreground">Tanggal</dt><dd>{tanggal(row.created_at)}</dd></div>
            </dl>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2">
              <p className="text-xs text-muted-foreground">Nominal <strong className="ml-1 text-foreground">{rupiah(row.nominal)}</strong></p>
              <DepositActions row={row} />
            </div>
          </article>
        )) : <p className="glass rounded-xl p-5 text-center text-sm text-muted-foreground">Belum ada data.</p>}
      </div>
      <div className="hidden sm:block">
        <DataTable
          columns={['Gmail', 'Password', 'User', 'Room', 'Rate', 'Tanggal', 'Status', 'Nominal', 'Aksi']}
          rows={tableRows}
        />
      </div>
    </>
  )
}

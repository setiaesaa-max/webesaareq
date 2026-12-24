import { History } from 'lucide-react'
import { DataTable } from '@/components/ui-kit'
import type { CheckerHistoryRow } from '@/lib/checker'
import { rupiah, tanggal } from '@/lib/format'
import { isCheckerErrorStatus } from '@/lib/checker-status'

export function CheckerHistory({ rows }: { rows: CheckerHistoryRow[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-foreground/90">
        <History className="size-4 text-primary" aria-hidden="true" />
        Riwayat Checker
      </h2>
      <div className="space-y-3 sm:hidden">
        {rows.length ? rows.map((row) => {
          const errors = row.results.filter((result) => isCheckerErrorStatus(result.status))
          const logins = row.results.filter((result) => result.status === 'login').length
          const captchas = row.results.filter((result) => result.status === 'captcha').length
          return (
            <article key={row.id} className="glass rounded-2xl border border-white/5 p-4">
              <p className="text-xs text-muted-foreground">{tanggal(row.createdAt)}</p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <p>Total <strong className="ml-1 text-foreground">{row.total}</strong></p>
                <p>Gagal dicek <strong className="ml-1 text-rose-300">{errors.length}</strong></p>
                <p>Login <strong className="ml-1 text-emerald-300">{logins}</strong></p>
                <p>Captcha <strong className="ml-1 text-amber-300">{captchas}</strong></p>
                <p className="col-span-2">Ditagih <strong className="ml-1 text-foreground">{rupiah(row.charged)}</strong></p>
              </div>
            </article>
          )
        }) : <p className="glass rounded-2xl p-6 text-center text-sm text-muted-foreground">Belum ada riwayat checker.</p>}
      </div>
      <div className="hidden sm:block">
        <DataTable
          columns={['Waktu', 'Total', 'Gagal dicek', 'Login', 'Captcha', 'Ditagih']}
          rows={rows.map((row) => {
            const errors = row.results.filter((result) => isCheckerErrorStatus(result.status))
            return [
              tanggal(row.createdAt),
              row.total,
              <span key="errors" className={errors.length ? 'font-semibold text-rose-300' : 'text-muted-foreground'}>{errors.length}</span>,
              <span key="login" className="text-emerald-300">{row.results.filter((result) => result.status === 'login').length}</span>,
              <span key="captcha" className="text-amber-300">{row.results.filter((result) => result.status === 'captcha').length}</span>,
              rupiah(row.charged),
            ]
          })}
        />
      </div>
    </section>
  )
}

import { BarChart3, Crown, History } from 'lucide-react'
import { Card, DataTable } from '@/components/ui-kit'
import type { CheckerAdminData } from '@/lib/checker'
import { rupiah, tanggal } from '@/lib/format'

const angka = (n: number) => n.toLocaleString('id-ID')

export function CheckerAdmin({ data }: { data: CheckerAdminData }) {
  const all = data.periods.find((p) => p.key === 'all')
  const totalGmail = all?.gmails ?? 0
  const paid = data.status.login + data.status.captcha
  const paidRate = totalGmail ? Math.round((paid / totalGmail) * 100) : 0
  const avg = all?.checks ? Math.round(all.revenue / all.checks) : 0
  const statusBars = [
    { label: 'Login', value: data.status.login, cls: 'bg-emerald-400' },
    { label: 'Captcha', value: data.status.captcha, cls: 'bg-amber-400' },
    { label: 'Gagal dicek', value: data.status.failed, cls: 'bg-rose-400' },
    { label: 'Lainnya (tidak ditagih)', value: data.status.other, cls: 'bg-slate-400' },
  ]

  return (
    <div className="flex flex-col gap-5">
      <Card title="Ringkasan Bisnis Checker" icon={<BarChart3 />}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.periods.map((p) => (
            <div key={p.key} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{p.label}</p>
              <p className="mt-1 text-xl font-bold text-emerald-300">{rupiah(p.revenue)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                <b className="text-foreground">{angka(p.gmails)}</b> Gmail dicek · {angka(p.checks)}× cek · {angka(p.users)} user
              </p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <p className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">Gmail ditagih (login + captcha): <b>{angka(paid)}</b> ({paidRate}%)</p>
          <p className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">Rata-rata tagihan per cek: <b>{rupiah(avg)}</b></p>
        </div>
        <div className="mt-4 flex flex-col gap-2">
          {statusBars.map((s) => (
            <div key={s.label} className="flex flex-col gap-1">
              <div className="flex justify-between text-xs"><span className="text-muted-foreground">{s.label}</span><b>{angka(s.value)}</b></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full rounded-full ${s.cls}`} style={{ width: `${totalGmail ? (s.value / totalGmail) * 100 : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Top User Bulan Ini" icon={<Crown />}>
        {data.topUsers.length ? (
          <ol className="flex flex-col gap-2">
            {data.topUsers.map((u, i) => (
              <li key={u.username} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm">
                <span className="min-w-0 truncate"><b className="mr-2 text-primary">#{i + 1}</b>{u.username}</span>
                <span className="shrink-0 text-right text-xs text-muted-foreground">{angka(u.gmails)} Gmail · {u.checks}×<br /><b className="text-sm text-emerald-300">{rupiah(u.charged)}</b></span>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted-foreground">Belum ada pemakaian bulan ini.</p>}
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-foreground/90">
          <History className="size-4 text-primary" aria-hidden="true" />
          Riwayat Checker Semua User <span className="font-normal text-muted-foreground">(100 terakhir)</span>
        </h2>
        <div className="space-y-3 sm:hidden">
          {data.rows.length ? data.rows.map((r) => (
            <article key={r.id} className="glass rounded-2xl border border-white/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold">{r.username}</p>
                <p className="shrink-0 text-xs text-muted-foreground">{tanggal(r.createdAt)}</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <p>Dicek <strong className="ml-1">{angka(r.total)}</strong></p>
                <p>Gagal <strong className="ml-1 text-rose-300">{r.failed}</strong></p>
                <p>Login <strong className="ml-1 text-emerald-300">{r.login}</strong></p>
                <p>Captcha <strong className="ml-1 text-amber-300">{r.captcha}</strong></p>
                <p className="col-span-2">Ditagih <strong className="ml-1 text-emerald-300">{rupiah(r.charged)}</strong></p>
              </div>
            </article>
          )) : <p className="glass rounded-2xl p-6 text-center text-sm text-muted-foreground">Belum ada riwayat checker.</p>}
        </div>
        <div className="hidden sm:block">
          <DataTable
            columns={['Waktu', 'User', 'Dicek', 'Login', 'Captcha', 'Gagal', 'Ditagih']}
            rows={data.rows.map((r) => [
              tanggal(r.createdAt),
              <b key="u">{r.username}</b>,
              angka(r.total),
              <span key="l" className="text-emerald-300">{r.login}</span>,
              <span key="c" className="text-amber-300">{r.captcha}</span>,
              <span key="f" className={r.failed ? 'font-semibold text-rose-300' : 'text-muted-foreground'}>{r.failed}</span>,
              <b key="ch" className="text-emerald-300">{rupiah(r.charged)}</b>,
            ])}
          />
        </div>
      </section>
    </div>
  )
}

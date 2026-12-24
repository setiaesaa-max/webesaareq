'use client'

import { BadgeCheck, CircleAlert, LoaderCircle, RefreshCw, Smartphone, TrendingUp, Wallet } from 'lucide-react'
import useSWR from 'swr'
import { formatDate, formatIDR } from '@/lib/nokos/catalog'

type Topup = {
  id: string
  username: string
  amount: number
  creditedAmount: number
  creditedAt: string
}

type BusinessSummary = {
  totalOrders: number
  eligibleOrders: number
  grossRevenue: number
  providerCost: number
  grossProfit: number
  depositFees: number
  netProfit: number
  successfulTopups: number
  recentTopups: Topup[]
}

async function fetchBusinessSummary(url: string): Promise<BusinessSummary> {
  const response = await fetch(url, { cache: 'no-store' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Ringkasan bisnis belum dapat dimuat.')
  return result
}

function count(value: number) {
  return new Intl.NumberFormat('id-ID').format(value)
}

function MetricCard({ label, value, detail, icon: Icon }: {
  label: string
  value: string
  detail: string
  icon: typeof Smartphone
}) {
  return (
    <article className="business-metric-card">
      <div className="business-metric-label"><span className="business-metric-icon"><Icon aria-hidden="true" /></span>{label}</div>
      <strong className="business-metric-value">{value}</strong>
      <small className="business-metric-detail">{detail}</small>
    </article>
  )
}

export function AdminBusinessSummary() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<BusinessSummary>(
    '/api/nokos/admin/business',
    fetchBusinessSummary,
    { refreshInterval: 60_000, revalidateOnFocus: true },
  )

  return (
    <section className="business-summary" aria-labelledby="business-summary-title">
      <div className="section-heading business-summary-heading">
        <div>
          <span className="eyebrow">ANALITIK NOKOS</span>
          <h2 id="business-summary-title">Ringkasan bisnis sepanjang masa</h2>
        </div>
        <button className="text-action" type="button" onClick={() => void mutate()} disabled={isValidating} aria-label="Perbarui ringkasan bisnis">
          <RefreshCw className={isValidating ? 'spin' : ''} aria-hidden="true" /> Perbarui
        </button>
      </div>

      {error && data && <div className="business-summary-alert" role="status">Data terakhir ditampilkan; pembaruan terbaru belum berhasil.</div>}
      {!data && isLoading && <div className="business-summary-state" role="status"><LoaderCircle className="spin" aria-hidden="true" /> Memuat ringkasan bisnis…</div>}
      {!data && error && <div className="business-summary-alert" role="alert"><CircleAlert aria-hidden="true" /><span>{error.message}</span><button className="text-action" type="button" onClick={() => void mutate()}>Coba lagi</button></div>}

      {data && <>
        <div className="business-summary-grid">
          <MetricCard label="Total order" value={count(data.totalOrders)} detail={`${count(data.eligibleOrders)} order tanpa refund`} icon={Smartphone} />
          <MetricCard label="Keuntungan kotor sepanjang masa" value={formatIDR(data.grossProfit)} detail={`Omzet ${formatIDR(data.grossRevenue)} · biaya provider ${formatIDR(data.providerCost)}`} icon={TrendingUp} />
          <MetricCard label="Keuntungan bersih sepanjang masa" value={formatIDR(data.netProfit)} detail={`Setelah potongan isi saldo ${formatIDR(data.depositFees)}`} icon={Wallet} />
          <MetricCard label="Isi saldo berhasil" value={count(data.successfulTopups)} detail="Akumulasi sepanjang masa" icon={BadgeCheck} />
        </div>

        <p className="business-summary-note">Laba kotor dihitung dari harga order dikurangi biaya provider, setelah refund dikeluarkan. Laba bersih dikurangi selisih nominal deposit dan saldo yang dikreditkan; beban lain yang tidak tercatat belum termasuk.</p>

        <section className="history-panel business-topups" aria-labelledby="successful-topups-title">
          <div className="section-heading">
            <div><span className="eyebrow">PEMBAYARAN TERKONFIRMASI</span><h2 id="successful-topups-title">Riwayat isi saldo berhasil</h2></div>
            <span className="count-chip">{count(data.successfulTopups)} berhasil</span>
          </div>
          {data.recentTopups.length ? (
            <ol className="business-topup-list">
              {data.recentTopups.map((topup) => (
                <li className="business-topup-row" key={topup.id}>
                  <div className="business-topup-user">
                    <span className="transaction-icon positive"><Wallet aria-hidden="true" /></span>
                    <span className="business-topup-copy"><strong>{topup.username}</strong><small><BadgeCheck aria-hidden="true" /> Berhasil · {formatDate(topup.creditedAt)}</small></span>
                  </div>
                  <span className="business-topup-amount"><strong>{formatIDR(topup.amount)}</strong><small>Saldo masuk {formatIDR(topup.creditedAmount)}</small></span>
                </li>
              ))}
            </ol>
          ) : <p className="empty-inline">Belum ada isi saldo berhasil.</p>}
        </section>
      </>}
    </section>
  )
}

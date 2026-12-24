'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleAlert,
  CreditCard,
  History,
  Loader2,
  MailSearch,
  QrCode,
  RefreshCw,
  Smartphone,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui-kit'
import { inputCls, rupiah, tanggal } from '@/lib/format'
import { calculateDepositFee, calculateDepositNet } from '@/lib/nokos/payment-fee'
import { cn } from '@/lib/utils'

type Transaction = { id: string; type: 'topup' | 'purchase' | 'refund'; amount: number; note: string; createdAt: string }
type Deposit = {
  id: string
  amount: number
  qrPayload: string | null
  qrImageUrl: string | null
  paymentUrl: string | null
  payAmount?: number | null
  provider?: string
  status: string
  createdAt: string
  expiresAt: string | null
}
type PortalData = { balance: number; transactions: Transaction[]; deposits: Deposit[]; paymentConfigured: boolean; paymentGateway?: string }

const MIN = 1_000
const MAX = 2_000_000
const CHOICES = [5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000]

const FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'topup', label: 'Isi saldo' },
  { id: 'purchase', label: 'Pemakaian' },
  { id: 'refund', label: 'Refund' },
] as const
type Filter = (typeof FILTERS)[number]['id']

const depositStatus: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Berhasil', cls: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30' },
  pending: { label: 'Menunggu bayar', cls: 'bg-amber-400/10 text-amber-300 ring-amber-400/30' },
  expired: { label: 'Kedaluwarsa', cls: 'bg-slate-400/10 text-slate-300 ring-slate-400/30' },
  failed: { label: 'Gagal', cls: 'bg-rose-400/10 text-rose-300 ring-rose-400/30' },
}

const fetchJson = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Permintaan gagal.')
  return data
}

function sourceOf(t: Transaction): { label: string; icon: LucideIcon } {
  if (t.type === 'topup') return { label: 'Isi saldo', icon: Wallet }
  if (t.type === 'refund') return { label: 'Refund', icon: Undo2 }
  return /checker/i.test(t.note) ? { label: 'Gmail Checker', icon: MailSearch } : { label: 'Nokos OTP', icon: Smartphone }
}

export function TopupClient() {
  const { data, error, isLoading, mutate } = useSWR<PortalData>('/api/nokos/portal', fetchJson, { revalidateOnFocus: true })
  const [amount, setAmount] = useState('25000')
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [activeDepositId, setActiveDepositId] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  // QR hanya ditampilkan setelah user memilih nominal dan berhasil membuatnya.
  const pendingDeposit = data?.deposits.find((d) => d.id === activeDepositId && d.status === 'pending')

  const { data: verification } = useSWR<{ status: string }>(
    pendingDeposit ? `/api/nokos/deposits/${encodeURIComponent(pendingDeposit.id)}/verify` : null,
    async (url: string) => {
      const res = await fetch(url, { method: 'POST' })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Status pembayaran belum tersedia.')
      return result
    },
    {
      refreshInterval: (r) => {
        if (!pendingDeposit) return 0
        if (r && r.status !== 'pending') return 0
        const umur = Date.now() - new Date(pendingDeposit.createdAt).getTime()
        if (umur > 30 * 60 * 1000) return 0
        if (pendingDeposit.expiresAt && Date.now() > new Date(pendingDeposit.expiresAt).getTime()) return 0
        return 20_000
      },
      revalidateOnFocus: false,
      dedupingInterval: 10_000,
    },
  )

  useEffect(() => {
    if (verification?.status === 'paid') {
      void mutate()
      setMessage({ tone: 'ok', text: 'Pembayaran terkonfirmasi dan saldo sudah ditambahkan.' })
    }
  }, [verification?.status, mutate])

  const value = Number(amount)
  const valid = Number.isSafeInteger(value) && value >= MIN && value <= MAX
  const transactions = useMemo(
    () => (data?.transactions ?? []).filter((t) => filter === 'all' || t.type === filter),
    [data?.transactions, filter],
  )

  async function createDeposit() {
    if (!valid) return setMessage({ tone: 'err', text: `Nominal harus ${rupiah(MIN)} – ${rupiah(MAX)}.` })
    setBusy('create')
    setMessage(null)
    try {
      const res = await fetch('/api/nokos/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: value }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'QR belum dapat dibuat.')
      await mutate()
      // API mengembalikan deposit di dalam properti `deposit`; gunakan id itu agar QR langsung tampil.
      setActiveDepositId(result.deposit?.id ?? result.id ?? '')
    } catch (reason) {
      setMessage({ tone: 'err', text: reason instanceof Error ? reason.message : 'QR belum dapat dibuat.' })
    } finally {
      setBusy(null)
    }
  }

  async function verify(deposit: Deposit) {
    setBusy(deposit.id)
    setMessage(null)
    try {
      const res = await fetch(`/api/nokos/deposits/${encodeURIComponent(deposit.id)}/verify`, { method: 'POST' })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Status pembayaran belum dapat diperiksa.')
      await mutate()
      if (result.status === 'paid') setMessage({ tone: 'ok', text: 'Pembayaran terkonfirmasi dan saldo sudah ditambahkan.' })
      else if (result.status === 'pending') setMessage({ tone: 'err', text: 'Pembayaran belum terdeteksi. Periksa lagi setelah QR dibayar.' })
      else setMessage({ tone: 'err', text: `Status pembayaran: ${depositStatus[result.status]?.label ?? result.status}.` })
    } catch (reason) {
      setMessage({ tone: 'err', text: reason instanceof Error ? reason.message : 'Status pembayaran belum dapat diperiksa.' })
    } finally {
      setBusy(null)
    }
  }

  if (isLoading) {
    return (
      <div className="glass flex items-center justify-center gap-2 rounded-2xl p-10 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Memuat saldo…
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="glass flex flex-col items-center gap-3 rounded-2xl p-10 text-center">
        <CircleAlert className="size-6 text-rose-300" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{error?.message ?? 'Saldo belum dapat dimuat.'}</p>
        <Button size="sm" onClick={() => mutate()}>Coba lagi</Button>
      </div>
    )
  }

  return (
    <>
      <section className="glass relative flex animate-fade-up flex-col gap-2 overflow-hidden rounded-2xl p-5 md:p-6">
        <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-20 size-44 rounded-full bg-primary/25 blur-3xl" />
        <span className="relative text-xs tracking-[0.14em] text-muted-foreground uppercase">Saldo tersedia</span>
        <span className="relative font-display text-3xl font-bold tracking-tight tabular-nums md:text-4xl">{rupiah(data.balance)}</span>
        <span className="relative text-sm text-muted-foreground">Dipakai bersama untuk Gmail Checker dan Nokos OTP.</span>
      </section>

      {message && (
        <div
          role={message.tone === 'err' ? 'alert' : 'status'}
          className={cn(
            'rounded-xl border px-4 py-3 text-sm',
            message.tone === 'ok'
              ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
              : 'border-rose-400/30 bg-rose-400/10 text-rose-200',
          )}
        >
          {message.text}
        </div>
      )}

      {pendingDeposit ? (
        <Card title="Bayar dengan QRIS" icon={<QrCode />}>
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">
              Scan QR lalu bayar tepat <b className="text-foreground">{rupiah(pendingDeposit.payAmount ?? pendingDeposit.amount)}</b>
              {pendingDeposit.payAmount && pendingDeposit.payAmount !== pendingDeposit.amount ? ` (nominal ${rupiah(pendingDeposit.amount)} + biaya admin & kode unik ${rupiah(pendingDeposit.payAmount - pendingDeposit.amount)})` : ''}. Saldo masuk{' '}
              <b className="text-emerald-300">{rupiah(pendingDeposit.provider === 'kipay' ? pendingDeposit.amount : calculateDepositNet(pendingDeposit.amount))}</b>{pendingDeposit.provider === 'kipay' ? '.' : ' setelah potongan biaya 2%.'}
            </p>
            <div className="flex size-60 items-center justify-center rounded-2xl bg-white p-2">
              {pendingDeposit.qrPayload ? (
                <QRCodeSVG value={pendingDeposit.qrPayload} size={224} level="M" />
              ) : pendingDeposit.qrImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pendingDeposit.qrImageUrl} alt="Kode QR pembayaran" referrerPolicy="no-referrer" className="size-full object-contain" />
              ) : (
                <span className="text-sm text-slate-700">Gunakan tombol halaman pembayaran di bawah.</span>
              )}
            </div>
            {pendingDeposit.expiresAt && (
              <span className="text-xs text-muted-foreground">Berlaku sampai {tanggal(pendingDeposit.expiresAt)}</span>
            )}
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
              Status dicek otomatis setiap 20 detik
            </span>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => verify(pendingDeposit)} disabled={busy === pendingDeposit.id}>
                {busy === pendingDeposit.id ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <RefreshCw data-icon="inline-start" />}
                Cek status
              </Button>
              {pendingDeposit.paymentUrl && (
                <Button size="sm" variant="outline" render={<a href={pendingDeposit.paymentUrl} target="_blank" rel="noreferrer" />}>
                  Buka halaman pembayaran
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setActiveDepositId('')}>
                Ganti nominal
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card title="Isi saldo via QRIS" icon={<CreditCard />} className="[animation-delay:80ms]">
          {!data.paymentConfigured && (
            <p className="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              Gateway pembayaran belum diatur admin.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Pilih nominal">
            {CHOICES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={value === c}
                onClick={() => setAmount(String(c))}
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-sm font-medium tabular-nums transition-colors',
                  value === c
                    ? 'border-primary/50 bg-primary/15 text-foreground'
                    : 'border-white/10 bg-white/[0.03] text-muted-foreground hover:border-white/20 hover:text-foreground',
                )}
              >
                {rupiah(c)}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Nominal lainnya
            <input
              type="number"
              inputMode="numeric"
              min={MIN}
              max={MAX}
              step={1000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputCls}
            />
          </label>
          <p className="rounded-xl border border-white/8 bg-white/[0.03] px-4 py-3 text-sm text-muted-foreground">
            {data.paymentGateway === 'kipay' ? (
              <>Saldo masuk <b className="text-emerald-300">{rupiah(valid ? value : 0)}</b> penuh. Nominal yang dibayar bisa sedikit lebih besar karena kode unik dan biaya admin, dan akan ditampilkan di QR.</>
            ) : (
              <>
                Bayar <b className="text-foreground">{rupiah(valid ? value : 0)}</b> · biaya 2% ({rupiah(valid ? calculateDepositFee(value) : 0)}) · saldo masuk{' '}
                <b className="text-emerald-300">{rupiah(valid ? calculateDepositNet(value) : 0)}</b>
              </>
            )}
          </p>
          <Button size="lg" onClick={createDeposit} disabled={busy === 'create' || !valid || !data.paymentConfigured}>
            {busy === 'create' ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <QrCode data-icon="inline-start" />}
            {busy === 'create' ? 'Membuat QR…' : `Buat QR · ${rupiah(valid ? value : 0)}`}
          </Button>
        </Card>
      )}

      <Card
        title="Riwayat transaksi"
        icon={<History />}
        className="[animation-delay:140ms]"
        action={<span className="text-xs text-muted-foreground">{data.transactions.length} catatan</span>}
      >
        <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1" role="group" aria-label="Filter transaksi">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                filter === f.id
                  ? 'border-primary/40 bg-primary/15 text-foreground'
                  : 'border-white/10 text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {transactions.length ? (
          <ul className="flex flex-col divide-y divide-white/5">
            {transactions.map((t) => {
              const positive = t.amount > 0
              const { label, icon: Icon } = sourceOf(t)
              return (
                <li key={t.id} className="flex items-center gap-3 py-3">
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset',
                      positive ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25' : 'bg-white/5 text-muted-foreground ring-white/10',
                    )}
                  >
                    {positive ? <ArrowDownLeft className="size-4" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{t.note}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Icon className="size-3" aria-hidden="true" />
                      {label} · {tanggal(t.createdAt)}
                    </span>
                  </span>
                  <span className={cn('shrink-0 text-sm font-semibold tabular-nums', positive ? 'text-emerald-300' : 'text-foreground')}>
                    {positive ? '+' : '−'}
                    {rupiah(Math.abs(t.amount))}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">Belum ada transaksi.</p>
        )}
      </Card>

      <Card title="Pembayaran QRIS" icon={<CreditCard />} className="[animation-delay:200ms]">
        {data.deposits.length ? (
          <ul className="flex flex-col divide-y divide-white/5">
            {data.deposits.map((d) => {
              const meta = depositStatus[d.status] ?? { label: d.status, cls: 'bg-white/5 text-muted-foreground ring-white/10' }
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium tabular-nums">{rupiah(d.amount)}</span>
                    <span className="text-xs text-muted-foreground">{tanggal(d.createdAt)}</span>
                  </span>
                  <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset', meta.cls)}>{meta.label}</span>
                  {['pending', 'expired'].includes(d.status) && (
                    <Button size="sm" variant="outline" onClick={() => verify(d)} disabled={busy === d.id} aria-label={`Cek status pembayaran ${rupiah(d.amount)}`}>
                      {busy === d.id ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <RefreshCw data-icon="inline-start" />}
                      Cek
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">Belum ada pembayaran QRIS.</p>
        )}
      </Card>
    </>
  )
}

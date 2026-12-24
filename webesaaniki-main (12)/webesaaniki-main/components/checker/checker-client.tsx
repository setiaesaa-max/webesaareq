'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle2, Copy, Loader2, MailSearch, Search, ShieldAlert, UserRoundX, Wallet, XCircle, type LucideIcon } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui-kit'
import { runChecker, type CheckerResult } from '@/lib/checker'
import { inputCls, rupiah } from '@/lib/format'
import { cn } from '@/lib/utils'
import { isCheckerErrorStatus } from '@/lib/checker-status'

const PRICE = 70

type StatusMeta = { label: string; ring: string; text: string; glow: string; icon: LucideIcon }
export const statusMeta: Record<string, StatusMeta> = {
  login: { label: 'Login', ring: 'ring-emerald-400/30', text: 'text-emerald-300', glow: 'from-emerald-400/20', icon: CheckCircle2 },
  captcha: { label: 'Captcha', ring: 'ring-amber-400/30', text: 'text-amber-300', glow: 'from-amber-400/20', icon: ShieldAlert },
  verify: { label: 'Verify', ring: 'ring-sky-400/30', text: 'text-sky-300', glow: 'from-sky-400/20', icon: ShieldAlert },
  unregistered: { label: 'Unregistered', ring: 'ring-slate-400/30', text: 'text-slate-300', glow: 'from-slate-400/15', icon: UserRoundX },
  disabled: { label: 'Disabled', ring: 'ring-slate-400/30', text: 'text-slate-300', glow: 'from-slate-400/15', icon: XCircle },
  failed: { label: 'Gagal dicek', ring: 'ring-rose-400/30', text: 'text-rose-300', glow: 'from-rose-400/20', icon: XCircle },
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    document.execCommand('copy')
    field.remove()
  }
}

export function CheckerClient({ initialBalance, initialResults = [] }: { initialBalance: number; initialResults?: CheckerResult[] }) {
  const [emails, setEmails] = useState('')
  const [results, setResults] = useState<CheckerResult[]>(initialResults)
  const [balance, setBalance] = useState(initialBalance)
  const [charged, setCharged] = useState(0)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const [pending, startTransition] = useTransition()

  const parsed = useMemo(() => [...new Set(emails.split(/\r?\n/).map((e) => e.trim().toLowerCase()).filter(Boolean))], [emails])
  const counts = useMemo(() => results.reduce<Record<string, number>>((all, r) => ({ ...all, [r.status]: (all[r.status] ?? 0) + 1 }), {}), [results])
  const errorCount = useMemo(() => results.filter((result) => isCheckerErrorStatus(result.status)).length, [results])
  const needed = parsed.length * PRICE

  function check() {
    if (!parsed.length) return setError('Masukkan minimal satu email Gmail.')
    setError('')
    setResults([])
    startTransition(async () => {
      const res = await runChecker(parsed)
      if (typeof res.balance === 'number') setBalance(res.balance)
      if (!res.ok) return setError(res.error)
      setResults(res.results)
      setCharged(res.charged)
    })
  }

  async function copyStatus(status: string) {
    await copyText(results.filter((r) => r.status === status).map((r) => r.email).join('\n'))
    setCopied(status)
    setTimeout(() => setCopied(''), 1400)
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="glass relative flex animate-fade-up flex-col gap-2 overflow-hidden rounded-2xl p-5 md:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-20 size-44 rounded-full bg-primary/25 blur-3xl" />
          <span className="relative text-xs tracking-[0.14em] text-muted-foreground uppercase">Saldo kamu</span>
          <span className="relative font-display text-3xl font-bold tracking-tight tabular-nums md:text-4xl">{rupiah(balance)}</span>
          <span className="relative text-sm text-muted-foreground">
            {'≈ '}
            {Math.floor(balance / PRICE).toLocaleString('id-ID')} email bisa dicek
          </span>
          <Link href="/isi-saldo" className={cn(buttonVariants({ size: 'sm' }), 'relative mt-2 self-start')}>
            <Wallet data-icon="inline-start" />
            Isi Saldo
          </Link>
        </section>
        <section className="glass relative flex animate-fade-up flex-col gap-3 overflow-hidden rounded-2xl p-5 [animation-delay:80ms] md:p-6">
          <span className="text-xs tracking-[0.14em] text-muted-foreground uppercase">Biaya</span>
          <p className="text-sm leading-relaxed text-foreground/90">
            <b className="text-primary">{rupiah(PRICE)}</b> per email yang berstatus <b className="text-emerald-300">login</b> atau{' '}
            <b className="text-amber-300">captcha</b>. Status lainnya gratis dan saldonya dikembalikan otomatis.
          </p>
          <p className="text-xs text-muted-foreground">Saldo dipakai bersama dengan Nokos OTP.</p>
        </section>
      </div>

      <Card title="Daftar Gmail (1 email per baris)" icon={<MailSearch />} className="[animation-delay:140ms]">
        <label className="flex flex-col gap-2 text-sm font-medium">
          <span className="flex items-center justify-between">
            Email
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {parsed.length} Gmail
            </span>
          </span>
          <textarea
            rows={9}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder={'contoh1@gmail.com\ncontoh2@gmail.com'}
            className={`${inputCls} resize-y font-mono leading-relaxed`}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            Butuh saldo maks. <b className="text-foreground">{rupiah(needed)}</b>
          </span>
          <Button size="lg" onClick={check} disabled={pending || !parsed.length} className="group">
            {pending ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
            {pending ? 'Mengecek...' : 'Cek Sekarang'}
          </Button>
        </div>
        {pending && (
          <div className="rounded-xl border border-primary/25 bg-primary/10 p-4 text-sm">
            <span className="flex items-center gap-2 font-medium text-foreground">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              Memproses {parsed.length} Gmail
            </span>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/5">
              <div className="h-full w-1/3 animate-[shimmer_1.4s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-primary to-accent" />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Checker sedang berjalan, jangan tutup halaman.</p>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-300">
            {error}
          </p>
        )}
      </Card>

      {results.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.entries(statusMeta).map(([key, meta], i) => {
              const Icon = meta.icon
              return (
                <div
                  key={key}
                  style={{ animationDelay: `${i * 60}ms` }}
                  className={cn('glass relative animate-fade-up overflow-hidden rounded-2xl p-4 ring-1 ring-inset', meta.ring)}
                >
                  <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent opacity-60', meta.glow)} />
                  <Icon className={cn('relative size-6', meta.text)} aria-hidden="true" />
                  <p className={cn('relative mt-3 font-display text-3xl font-bold tabular-nums', meta.text)}>{key === 'failed' ? errorCount : counts[key] ?? 0}</p>
                  <p className="relative mt-1 text-sm text-muted-foreground">{meta.label}</p>
                </div>
              )
            })}
          </div>

          <div className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-sm text-foreground/90">
            Dicek <b>{results.length}</b> email · Ditagih <b>{(counts.login ?? 0) + (counts.captcha ?? 0)} login/captcha</b> ×{' '}
            {rupiah(PRICE)} = <b className="text-primary">{rupiah(charged)}</b> · Total error <b className="text-rose-300">{errorCount}</b>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {Object.entries(statusMeta)
              .filter(([key]) => (key === 'failed' ? errorCount : counts[key] ?? 0) > 0)
              .map(([key, meta]) => {
                const Icon = meta.icon
                const items = key === 'failed' ? results.filter((r) => isCheckerErrorStatus(r.status)) : results.filter((r) => r.status === key)
                return (
                  <article key={key} className={cn('glass animate-fade-up overflow-hidden rounded-2xl ring-1 ring-inset', meta.ring)}>
                    <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                      <h2 className="flex items-center gap-2 text-sm font-semibold">
                        <Icon className={cn('size-4', meta.text)} aria-hidden="true" />
                        {meta.label} <span className="text-muted-foreground">({items.length})</span>
                      </h2>
                      {key !== 'failed' && (
                        <button
                          onClick={() => copyStatus(key)}
                          aria-label={`Salin ${meta.label}`}
                          className={cn('rounded-lg p-2 transition-colors hover:bg-white/5', meta.text)}
                        >
                          <Copy className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {key === 'failed' ? (
                      <p className="px-4 py-3 text-sm text-muted-foreground">{items.length} hasil gagal atau error API. Email tidak ditampilkan.</p>
                    ) : (
                      <>
                        <div className="max-h-64 overflow-auto">
                          {items.map((item) => (
                            <p key={item.email} className="border-b border-white/5 px-4 py-2.5 font-mono text-sm text-foreground/80 last:border-0">
                              {item.email}
                            </p>
                          ))}
                        </div>
                        <button
                          onClick={() => copyStatus(key)}
                          className={cn('w-full border-t border-white/5 px-4 py-3 text-left text-xs font-semibold transition-colors hover:bg-white/5', meta.text)}
                        >
                          {copied === key ? 'Tersalin!' : `Salin semua ${meta.label}`}
                        </button>
                      </>
                    )}
                  </article>
                )
              })}
          </div>
        </>
      )}
    </>
  )
}

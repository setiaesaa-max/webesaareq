'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFormStatus } from 'react-dom'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { AlertTriangle, BookOpen, Check, Send, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'] })

const COUNTDOWN = 3
const CLOSE_MS = 200
// Kelas sorotan untuk kotak rules (ditulis lengkap agar ikut di-build Tailwind)
const HIGHLIGHT = ['ring-2', 'ring-rose-500', 'ring-offset-2', 'ring-offset-background', 'animate-pulse']

// Animasi murni CSS (transform + opacity saja) supaya jalan di GPU dan tidak kedip
const CSS = `
@keyframes sc-fade{from{opacity:0}to{opacity:1}}
@keyframes sc-fade-out{from{opacity:1}to{opacity:0}}
@keyframes sc-pop{from{opacity:0;transform:translate3d(0,28px,0) scale(.96)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}
@keyframes sc-pop-out{from{opacity:1;transform:translate3d(0,0,0) scale(1)}to{opacity:0;transform:translate3d(0,16px,0) scale(.97)}}
@keyframes sc-bar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
@keyframes sc-shake{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-6px,0,0)}75%{transform:translate3d(6px,0,0)}}
.sc-back{animation:sc-fade ${CLOSE_MS}ms ease-out both}
.sc-back[data-closing=true]{animation:sc-fade-out ${CLOSE_MS}ms ease-in both}
.sc-dlg{animation:sc-pop 380ms cubic-bezier(.22,1,.36,1) both;will-change:transform,opacity}
.sc-dlg[data-closing=true]{animation:sc-pop-out ${CLOSE_MS}ms cubic-bezier(.4,0,1,1) both}
.sc-bar{transform-origin:left center;animation:sc-bar ${COUNTDOWN}s linear forwards;will-change:transform}
.sc-shake{animation:sc-shake 360ms cubic-bezier(.36,.07,.19,.97) both}
@media (prefers-reduced-motion:reduce){.sc-back,.sc-dlg,.sc-bar,.sc-shake{animation-duration:1ms!important}}
`

type Props = {
  children: ReactNode
  pendingText?: string
  rulesId?: string
  className?: string
}

export function SetoranConfirmSubmit({ children, pendingText = 'Mengirim...', rulesId = 'rules-setoran', className }: Props) {
  const { pending } = useFormStatus()
  const anchorRef = useRef<HTMLSpanElement>(null)
  const getForm = () => anchorRef.current?.closest('form') ?? null
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [left, setLeft] = useState(COUNTDOWN)
  const [checked, setChecked] = useState(false)
  const [showError, setShowError] = useState(false)
  const [shake, setShake] = useState(0)
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  function close() {
    if (closing) return
    setClosing(true)
    window.setTimeout(() => {
      setOpen(false)
      setClosing(false)
    }, CLOSE_MS)
  }

  useEffect(() => {
    if (!open) return
    const timer = setInterval(() => setLeft((s) => (s <= 1 ? (clearInterval(timer), 0) : s - 1)), 1000)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function openDialog() {
    const form = getForm()
    if (form && !form.reportValidity()) return
    setChecked(false)
    setShowError(false)
    setLeft(COUNTDOWN)
    setClosing(false)
    setOpen(true)
  }

  function submit() {
    if (left > 0) return
    if (!checked) {
      setShowError(true)
      setShake((n) => n + 1)
      return
    }
    close()
    getForm()?.requestSubmit()
  }

  function readRules() {
    close()
    const el = document.getElementById(rulesId)
    if (!el) return
    el.classList.remove(...HIGHLIGHT)
    void el.offsetWidth
    el.classList.add(...HIGHLIGHT)
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => el.classList.remove(...HIGHLIGHT), 5000)
  }

  return (
    <>
      <span ref={anchorRef} hidden />
      <Button type="button" size="lg" disabled={pending} onClick={openDialog} className={className}>
        {pending ? pendingText : children}
      </Button>

      {mounted && open &&
        createPortal(
          <div
            data-closing={closing}
            className="sc-back fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-4 sm:items-center"
            onClick={(e) => e.target === e.currentTarget && close()}
          >
            <style>{CSS}</style>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="setoran-confirm-title"
              data-closing={closing}
              className={cn(
                jakarta.className,
                'sc-dlg relative flex w-full max-w-md transform-gpu flex-col gap-5 overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-b from-[#1b2046] to-[#101428] p-6 text-foreground shadow-[0_30px_80px_-20px_rgba(56,189,248,0.35)] mb-[env(safe-area-inset-bottom)]',
              )}
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_50%_0%,rgba(99,102,241,0.4),transparent_70%)]" />
              <button type="button" aria-label="Tutup" onClick={close} className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-white/5 text-muted-foreground transition-colors duration-200 hover:bg-white/10 hover:text-foreground">
                <X className="size-4" />
              </button>

              <div className="relative flex flex-col items-center gap-3 text-center">
                <div className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary to-cyan-400 text-white shadow-lg shadow-primary/40 ring-4 ring-white/5">
                  <ShieldCheck className="size-7" />
                </div>
                <div>
                  <h2 id="setoran-confirm-title" className="text-xl font-extrabold tracking-tight">Konfirmasi Setoran</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Cek sekali lagi sebelum data dikirim.</p>
                </div>
              </div>

              <div className="relative flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-400/20 text-amber-300">
                  <AlertTriangle className="size-4" />
                </span>
                <div className="text-sm">
                  <p className="font-bold text-amber-200">Wajib sesuai rules</p>
                  <p className="mt-0.5 text-amber-100/80">Pastikan Gmail sudah terdaftar akun Google sesuai rules setoran.</p>
                </div>
              </div>

              <button type="button" onClick={readRules} className="group flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold transition-colors duration-200 hover:border-primary/50 hover:bg-white/10 active:scale-[0.99]">
                <span className="flex items-center gap-2"><BookOpen className="size-4 text-primary" /> Baca rules setoran</span>
                <span className="text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5">→</span>
              </button>

              <div>
                <label
                  key={shake}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors duration-200',
                    checked ? 'border-emerald-400/60 bg-emerald-400/10' : 'border-white/10 bg-white/5 hover:bg-white/10',
                    showError && 'border-rose-500 bg-rose-500/10',
                    shake > 0 && showError && 'sc-shake',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setChecked(e.target.checked)
                      if (e.target.checked) setShowError(false)
                    }}
                    className="sr-only"
                  />
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors duration-200', checked ? 'border-emerald-400 bg-emerald-400 text-[#0b1020]' : 'border-white/30')}>
                    <Check className={cn('size-4 transition-transform duration-200 ease-out', checked ? 'scale-100' : 'scale-0')} strokeWidth={3} />
                  </span>
                  Sudah sesuai rules, lanjut setoran
                </label>
                {/* selalu dirender agar tidak ada loncatan layout saat pesan error muncul */}
                <div className={cn('grid transition-[grid-template-rows,opacity] duration-200 ease-out', showError ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                  <p role="alert" className="overflow-hidden pl-1 pt-2 text-sm font-bold text-rose-400">
                    Centang kotak ini dulu untuk melanjutkan
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{left > 0 ? 'Mohon baca dulu…' : 'Siap dikirim'}</span>
                  <span className={cn('min-w-[3.5rem] text-right font-semibold tabular-nums transition-colors duration-200', left === 0 && 'text-emerald-400')}>{left > 0 ? `${left} detik` : '✓'}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="sc-bar h-full w-full rounded-full bg-gradient-to-r from-primary to-cyan-400" />
                </div>
              </div>

              <div className="flex gap-3">
                <Button type="button" variant="outline" size="lg" className="flex-1 rounded-xl" onClick={close}>
                  Batal
                </Button>
                <Button type="button" size="lg" className="flex-[1.4] rounded-xl font-bold shadow-lg shadow-primary/30 transition-[opacity,transform] duration-300 active:scale-[0.98]" disabled={left > 0} onClick={submit}>
                  <Send data-icon="inline-start" /> Kirim Setoran
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

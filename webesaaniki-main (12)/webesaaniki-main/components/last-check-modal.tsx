'use client'

import { useEffect, useState } from 'react'
import { ChevronRight, Copy, Loader2, ScrollText, Send, X } from 'lucide-react'
import type { LastCheckBatch } from '@/lib/setoran-queue'

function formatTanggal(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function LastCheckResultModal({ initialBatch }: { initialBatch: LastCheckBatch | null }) {
  const [batch, setBatch] = useState<LastCheckBatch | null>(initialBatch)
  const [open, setOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<'ACCEPTED' | 'RETRYABLE' | 'REJECTED' | null>(null)
  const [copied, setCopied] = useState(false)

  const isRunning = batch?.status === 'QUEUED' || batch?.status === 'PROCESSING'

  useEffect(() => {
    if (!open && !isRunning) return
    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/last-check', { cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          if (data.batch) setBatch(data.batch)
        }
      } catch {
        // abaikan
      }
    }, 3000)
    return () => clearInterval(timer)
  }, [open, isRunning])

  async function handleOpen() {
    setOpen(true)
    setActiveCategory(null)
    try {
      const res = await fetch('/api/last-check', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (data.batch) setBatch(data.batch)
      }
    } catch {
      // ignore
    }
  }

  const accepted = batch?.items.filter((i) => i.outcome === 'ACCEPTED') ?? []
  const retryable = batch?.items.filter((i) => i.outcome === 'RETRYABLE') ?? []
  const rejected = batch?.items.filter((i) => i.outcome === 'REJECTED') ?? []

  const filteredList =
    activeCategory === 'ACCEPTED'
      ? accepted
      : activeCategory === 'RETRYABLE'
        ? retryable
        : activeCategory === 'REJECTED'
          ? rejected
          : []

  async function copyCategoryEmails() {
    const text = filteredList.map((i) => i.gmail).join('\n')
    if (!text) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <>
      <div className="flex justify-start">
        <button
          type="button"
          onClick={handleOpen}
          className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-foreground shadow-sm backdrop-blur-md transition hover:bg-white/[0.12] active:scale-[0.99]"
        >
          {isRunning ? (
            <Loader2 className="size-4 animate-spin text-primary" />
          ) : (
            <ScrollText className="size-4 text-primary" />
          )}
          <span>Hasil Pengecekan Terakhir</span>
          {isRunning && (
            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-primary">
              Antri
            </span>
          )}
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0f172a] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Send className="size-5 text-sky-400" />
                <h3 className="text-lg font-bold tracking-tight">Hasil Storan</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="size-5" />
              </button>
            </div>

            {!batch ? (
              <p className="py-10 text-center text-sm text-zinc-400">
                Belum ada riwayat pengecekan setoran.
              </p>
            ) : (
              <>
                <p className="mt-1 text-center text-xs text-zinc-400">
                  Hasil pemeriksaan FIFO untuk {batch.total_count} Gmail
                </p>

                <div className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Total Gmail</span>
                    <span className="font-bold tabular-nums">{batch.total_count}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Selesai diperiksa</span>
                    <span className="font-bold tabular-nums">{batch.checked_count}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">Status antrean</span>
                    <span className="font-bold tracking-wide text-sky-300 uppercase">
                      {batch.status === 'QUEUED'
                        ? `QUEUED (Urutan #${batch.queue_position})`
                        : batch.status}
                    </span>
                  </div>
                  <p className="pt-1 text-xs text-zinc-400">Dibuat: {formatTanggal(batch.created_at)}</p>
                </div>

                {activeCategory ? (
                  <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setActiveCategory(null)}
                        className="text-xs font-medium text-sky-400 hover:underline"
                      >
                        ← Kembali ke ringkasan
                      </button>
                      <button
                        type="button"
                        onClick={copyCategoryEmails}
                        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
                      >
                        <Copy className="size-3" />
                        {copied ? 'Tersalin!' : 'Salin Semua'}
                      </button>
                    </div>
                    <ul className="max-h-52 space-y-1.5 overflow-y-auto font-mono text-xs">
                      {filteredList.length === 0 ? (
                        <li className="py-4 text-center text-zinc-400">Tidak ada Gmail di kategori ini.</li>
                      ) : (
                        filteredList.map((item) => (
                          <li
                            key={item.gmail}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5"
                          >
                            <span className="truncate">{item.gmail}</span>
                            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-zinc-300">
                              {item.checker_status ?? 'pending'}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-emerald-300">MASUK SETORAN</p>
                        <p className="text-xs text-emerald-200/80">Gmail LOGIN masuk daftar setoran</p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="text-right leading-tight">
                          <p className="text-lg font-bold text-emerald-300 tabular-nums">{accepted.length}</p>
                          <p className="text-[11px] text-emerald-200/80">Gmail</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveCategory('ACCEPTED')}
                          className="inline-flex items-center gap-0.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 shadow transition hover:bg-zinc-100"
                        >
                          Lihat <ChevronRight className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-amber-300">BISA DISETOR ULANG</p>
                        <p className="text-xs text-amber-200/80">Unregistered / gagal / error sistem</p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="text-right leading-tight">
                          <p className="text-lg font-bold text-amber-300 tabular-nums">{retryable.length}</p>
                          <p className="text-[11px] text-amber-200/80">Gmail</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveCategory('RETRYABLE')}
                          className="inline-flex items-center gap-0.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 shadow transition hover:bg-zinc-100"
                        >
                          Lihat <ChevronRight className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-rose-300">DITOLAK</p>
                        <p className="text-xs text-rose-200/80">Captcha / tidak memenuhi syarat</p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="text-right leading-tight">
                          <p className="text-lg font-bold text-rose-300 tabular-nums">{rejected.length}</p>
                          <p className="text-[11px] text-rose-200/80">Gmail</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveCategory('REJECTED')}
                          className="inline-flex items-center gap-0.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 shadow transition hover:bg-zinc-100"
                        >
                          Lihat <ChevronRight className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-4 w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3 text-sm font-semibold text-white shadow-lg transition hover:opacity-95"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </>
  )
}

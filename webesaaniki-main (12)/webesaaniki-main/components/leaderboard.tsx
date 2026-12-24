'use client'

import { useState } from 'react'
import { Crown, Medal, Trophy } from 'lucide-react'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { claimLeaderboard } from '@/lib/actions'
import { rupiah } from '@/lib/format'

type Row = { user_id: number; username: string; approved: number; amount: number; avatarUrl: string | null }
type Period = 'today' | 'week' | 'all'

const podiumStyles: Record<number, string> = {
  1: 'min-h-48 border-amber-300/35 bg-gradient-to-b from-amber-300/15 to-white/[0.025] shadow-[0_18px_50px_-28px_rgba(251,191,36,0.5)]',
  2: 'min-h-40 border-slate-200/20 bg-gradient-to-b from-slate-200/[0.08] to-white/[0.02]',
  3: 'min-h-36 border-orange-400/20 bg-gradient-to-b from-orange-400/[0.08] to-white/[0.02]',
}

function LeaderboardAvatar({ row, large = false }: { row: Row; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-gradient-to-br from-primary/30 to-accent/15 font-semibold text-foreground ${large ? 'size-14 text-base' : 'size-10 text-xs'}`}>
      {row.avatarUrl && !failed ? (
        <img src={row.avatarUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true">{row.username.slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  )
}

const prizeColors = ['#fbbf24', '#cbd5e1', '#fb923c']

function PrizeArt({ rank }: { rank: number }) {
  const color = prizeColors[rank - 1]
  return (
    <svg viewBox="0 0 64 72" className={rank === 1 ? 'h-20 w-16' : 'h-16 w-14'} aria-hidden="true">
      <path d="M14 2h14l8 26H22zM50 2H36l-8 26h14z" fill="#6366f1" />
      <circle cx="32" cy="46" r="23" fill={color} />
      <circle cx="32" cy="46" r="17" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" />
      <text x="32" y="54" textAnchor="middle" fontSize="22" fontWeight="800" fill="#1e1b2e">{rank}</text>
    </svg>
  )
}

export function Leaderboard({ weekly, today, all, rewards, thresholds, claimable, alreadyClaimed }: { weekly: Row[]; today: Row[]; all: Row[]; rewards: number[]; thresholds: number[]; claimable: boolean; alreadyClaimed: boolean }) {
  const [period, setPeriod] = useState<Period>('today')
  const rows = period === 'today' ? today : period === 'week' ? weekly : all
  const podiumOrder = [1, 0, 2]
  const periodLabel = period === 'today' ? 'Hari ini' : period === 'week' ? 'Minggu ini' : 'Sepanjang waktu'

  return (
    <section className="glass flex flex-col gap-5 rounded-2xl p-5 md:p-6" aria-labelledby="leaderboard-heading">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="leaderboard-heading" className="flex items-center gap-2 font-semibold">
            <Trophy className="size-4 text-amber-300" aria-hidden="true" />
            Leaderboard Gmail
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Peringkat berdasarkan Gmail yang disetujui dan total saldo yang masuk.</p>
        </div>
        <div role="group" aria-label="Periode leaderboard" className="inline-flex w-fit rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {([['today', 'Hari Ini'], ['week', 'Minggu Ini'], ['all', 'Semua']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${period === value ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <Medal className="size-4 text-primary" aria-hidden="true" />
        {periodLabel} · {rows.length.toLocaleString('id-ID')} peserta
      </div>

      {rows.length ? (
        <>
          <div className="mx-auto grid w-full max-w-3xl grid-cols-3 items-end gap-2 sm:gap-4">
            {podiumOrder.map((index) => {
              const row = rows[index]
              const rank = index + 1
              if (!row) return <div key={`podium-empty-${rank}`} aria-hidden="true" />
              return (
                <article key={row.user_id} className={`flex min-w-0 flex-col items-center justify-end gap-2 rounded-2xl border px-2 py-4 text-center ${podiumStyles[rank]}`}>
                  <span className={`flex size-8 items-center justify-center gap-0.5 rounded-full text-xs font-bold ${rank === 1 ? 'bg-amber-300/15 text-amber-200' : rank === 2 ? 'bg-slate-200/10 text-slate-200' : 'bg-orange-400/10 text-orange-200'}`}>
                    {rank === 1 && <Crown className="size-3" aria-hidden="true" />}
                    <span>{rank}</span>
                  </span>
                  <LeaderboardAvatar row={row} large />
                  <div className="w-full min-w-0">
                    <p className="truncate text-sm font-semibold">{row.username}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{row.approved.toLocaleString('id-ID')} Gmail</p>
                    <p className="mt-1 truncate text-xs font-semibold text-emerald-300">{rupiah(row.amount)}</p>
                  </div>
                </article>
              )
            })}
          </div>

          {rows.length > 3 && (
            <ol start={4} className="flex flex-col gap-2" aria-label="Peringkat 4 dan seterusnya">
              {rows.slice(3).map((row, index) => (
                <li key={row.user_id} className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.025] px-3 py-3 sm:px-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs font-bold text-muted-foreground">{index + 4}</span>
                  <LeaderboardAvatar row={row} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.username}</span>
                  <span className="shrink-0 text-right text-xs sm:text-sm">
                    <strong className="block text-foreground">{row.approved.toLocaleString('id-ID')} Gmail</strong>
                    <span className="text-muted-foreground">{rupiah(row.amount)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-muted-foreground">Belum ada Gmail disetujui untuk periode ini.</p>
      )}

      <div className="flex flex-col gap-4 rounded-2xl border border-amber-300/25 bg-gradient-to-b from-amber-300/10 to-primary/[0.05] p-4">
        <p className="text-center font-semibold">Reward pekan sebelumnya</p>
        <ul className="grid grid-cols-3 items-end gap-2">
          {[2, 1, 3].map((rank) => (
            <li key={rank} className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1 text-center ${rank === 1 ? 'py-4' : 'py-3'}`}>
              <PrizeArt rank={rank} />
              <strong className="text-sm sm:text-lg" style={{ color: prizeColors[rank - 1] }}>{rupiah(rewards[rank - 1])}</strong>
              <span className="text-xs text-muted-foreground">Target {thresholds[rank - 1]} Gmail</span>
            </li>
          ))}
        </ul>
        {alreadyClaimed && <p className="text-center text-xs font-medium text-emerald-300">Reward pekan sebelumnya sudah diklaim.</p>}
        <ActionForm action={claimLeaderboard} className="self-center">
          <SubmitButton size="sm" variant="outline" disabled={!claimable}>{alreadyClaimed ? 'Sudah diklaim' : 'Klaim reward'}</SubmitButton>
        </ActionForm>
      </div>
    </section>
  )
}

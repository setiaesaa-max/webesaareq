import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'

const badgeColors: Record<string, string> = {
  Menunggu: 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
  Dicek: 'bg-sky-500/20 text-sky-300 ring-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.25)]',
  Diproses: 'bg-sky-400/10 text-sky-300 ring-sky-400/30',
  Disetujui: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
  Ditolak: 'bg-rose-400/10 text-rose-300 ring-rose-400/30',
  Dikembalikan: 'bg-slate-400/10 text-slate-300 ring-slate-400/30',
}

export const delay = (i: number): CSSProperties => ({ animationDelay: `${i * 80}ms` })

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
        badgeColors[status] ?? 'bg-white/5 text-muted-foreground ring-white/10',
      )}
    >
      <span className="relative flex size-1.5" aria-hidden="true">
        {status === 'Menunggu' && <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />}
        <span className="relative size-1.5 rounded-full bg-current" />
      </span>
      {status}
    </span>
  )
}

export function DataTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return (
    <div className="glass animate-fade-up overflow-hidden rounded-2xl [animation-delay:120ms]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-white/5 bg-white/[0.02] text-left text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col" className="px-5 py-4 font-medium whitespace-nowrap">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                <tr
                  key={i}
                  style={delay(Math.min(i, 12))}
                  className="group animate-fade-up border-t border-white/5 transition-colors duration-300 hover:bg-primary/[0.06]"
                >
                  {r.map((cell, j) => (
                    <td
                      key={j}
                      className="px-5 py-3.5 whitespace-nowrap first:font-medium first:text-foreground group-hover:first:text-primary"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length} className="px-5 py-16 text-center">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <span className="flex size-12 animate-bounce items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-xl [animation-duration:2s]">
                      <span className="size-2 rounded-full bg-primary" />
                    </span>
                    Belum ada data
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function Card({
  title,
  icon,
  action,
  children,
  className,
}: {
  title: string
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'glass group/card relative flex animate-fade-up flex-col gap-5 overflow-hidden rounded-2xl p-5 transition-all duration-500 hover:border-white/15 md:p-6',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 size-48 rounded-full bg-primary/20 opacity-0 blur-3xl transition-opacity duration-700 group-hover/card:opacity-100"
      />
      <div className="relative flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-sm font-semibold tracking-wide text-foreground/90">
          {icon && (
            <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary/30 to-accent/20 text-primary ring-1 ring-white/10 transition-transform duration-500 group-hover/card:rotate-6 group-hover/card:scale-110 [&_svg]:size-4">
              {icon}
            </span>
          )}
          {title}
        </h2>
        {action}
      </div>
      <div className="relative flex flex-col gap-4">{children}</div>
    </section>
  )
}

export function PageTitle({ children, sub, action }: { children: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-gradient animate-gradient text-3xl font-bold tracking-tight text-balance md:text-4xl">
          {children}
        </h1>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatusPill({ open, openText = 'Setoran Dibuka', closedText = 'Setoran Ditutup' }: { open: boolean; openText?: string; closedText?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset backdrop-blur',
        open ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30' : 'bg-rose-400/10 text-rose-300 ring-rose-400/30',
      )}
    >
      <span className="relative flex size-2" aria-hidden="true">
        {open && <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-70" />}
        <span className="relative size-2 rounded-full bg-current" />
      </span>
      {open ? openText : closedText}
    </span>
  )
}

export function ClosedState({ title, message }: { title: string; message: string }) {
  return (
    <section className="glass relative flex animate-fade-up flex-col items-center gap-4 overflow-hidden rounded-2xl px-6 py-16 text-center">
      <div aria-hidden="true" className="absolute top-1/2 left-1/2 size-64 -translate-1/2 rounded-full bg-rose-500/10 blur-3xl" />
      <span className="relative flex size-16 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-2xl bg-rose-400/20 [animation-duration:2.4s]" />
        <span className="relative flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500/30 to-rose-500/5 text-rose-300 ring-1 ring-rose-400/30">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-6" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 1 1 8 0v4" strokeLinecap="round" />
          </svg>
        </span>
      </span>
      <h2 className="relative text-xl font-semibold">{title}</h2>
      <p className="relative max-w-sm text-sm text-pretty text-muted-foreground">{message}</p>
    </section>
  )
}

export function RulesNote({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-sm leading-relaxed font-medium text-amber-200">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-300 to-orange-500" />
      {children}
    </div>
  )
}

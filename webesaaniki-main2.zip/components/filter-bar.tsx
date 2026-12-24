'use client'

import { CalendarDays, ChevronDown, Search } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { labelStatusSetoran } from '@/lib/setoran-status'

type Filters = {
  tanggal: string
  status: string
  room: string
  from: string
  to: string
  q: string
}

type Counts = Record<string, number>

const statusOptions = [
  { value: 'semua', label: 'Semua' },
  { value: 'Menunggu', label: labelStatusSetoran('Menunggu') },
  { value: 'Dicek', label: labelStatusSetoran('Dicek') },
  { value: 'Disetujui', label: 'Disetujui' },
  { value: 'Ditolak', label: 'Ditolak' },
  { value: 'Dikembalikan', label: 'Dikembalikan' },
]

const dateOptions = [
  { value: 'semua', label: 'Semua' },
  { value: 'hari_ini', label: 'Hari ini' },
  { value: '7_hari', label: '7 hari' },
  { value: '30_hari', label: '30 hari' },
]

export default function FilterBar({ current, counts }: { current: Filters; counts: Counts }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [search, setSearch] = useState(current.q)
  const [dateOpen, setDateOpen] = useState(current.tanggal === 'custom')

  useEffect(() => setSearch(current.q), [current.q])

  function onChange(key: string, value: string) {
    if (key === 'tanggal') setDateOpen(value === 'custom')
    const params = new URLSearchParams(searchParams.toString())
    if (value === 'semua' || value === '') params.delete(key)
    else params.set(key, value)
    if (key === 'tanggal' && value !== 'custom') {
      params.delete('from')
      params.delete('to')
    }
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onChange('q', search.trim())
  }

  const fieldClass = 'h-11 w-full rounded-xl border border-white/10 bg-background/70 px-3.5 text-sm text-foreground shadow-sm outline-none placeholder:text-muted-foreground/70 focus:border-primary/60 focus:ring-4 focus:ring-primary/15'
  const allCount = Object.values(counts).reduce((total, count) => total + count, 0)

  return (
    <div role="group" aria-label="Filter riwayat setoran" className="flex flex-col gap-3">
      <form onSubmit={submitSearch} className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari Gmail..."
          aria-label="Cari Gmail di riwayat setoran"
          className={`${fieldClass} pl-11 text-sm`}
        />
      </form>

      <div role="group" aria-label="Filter status" className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-card/40 p-1">
        {statusOptions.map((option) => {
          const selected = current.status === option.value
          const count = option.value === 'semua' ? allCount : counts[option.value] ?? 0
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange('status', option.value)}
              className={`min-h-10 rounded-full px-2.5 text-xs font-medium transition-colors ${selected ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
            >
              {option.label} ({count})
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <label className="sm:w-48">
          <span className="sr-only">Filter room setoran</span>
          <select aria-label="Filter room setoran" value={current.room} onChange={(event) => onChange('room', event.target.value)} className={fieldClass}>
            <option value="semua">Semua room</option>
            <option value="good">Gmail Good</option>
            <option value="captcha">Gmail Captcha</option>
          </select>
        </label>

        <div role="group" aria-label="Filter periode" className="flex flex-wrap gap-1 rounded-full border border-white/10 bg-card/40 p-1">
          {dateOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={current.tanggal === option.value}
              onClick={() => onChange('tanggal', option.value)}
              className={`min-h-10 rounded-full px-2.5 text-xs font-medium transition-colors ${current.tanggal === option.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-card/40">
        <button
          type="button"
          aria-expanded={dateOpen}
          onClick={() => {
            const nextOpen = !dateOpen
            setDateOpen(nextOpen)
            if (nextOpen && current.tanggal !== 'custom') onChange('tanggal', 'custom')
          }}
          className="flex min-h-11 w-full items-center gap-2 px-3.5 text-left text-[13px] font-medium text-muted-foreground hover:bg-primary/10 hover:text-foreground"
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          Filter tanggal
          <ChevronDown className={`ml-auto size-4 transition-transform ${dateOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {dateOpen && (
          <div className="grid grid-cols-1 gap-3 border-t border-white/10 p-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Dari tanggal
              <input type="date" value={current.from} onChange={(event) => onChange('from', event.target.value)} className={fieldClass} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Sampai tanggal
              <input type="date" value={current.to} onChange={(event) => onChange('to', event.target.value)} className={fieldClass} />
            </label>
          </div>
        )}
      </div>
    </div>
  )
}

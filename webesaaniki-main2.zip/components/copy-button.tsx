'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { inputCls } from '@/lib/format'

type GmailRow = { gmail: string; createdAt: string; status: string; room?: string; sandi?: string }
type DateFilter = 'today' | 'yesterday' | '7' | '30' | 'custom' | 'all'

const TZ = 'Asia/Jakarta'
const dateKey = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value)
const shift = (date: Date, days: number) => new Date(date.getTime() - days * 86400000)

export function CopyGmailButton({ rows, hideFilters = false }: { rows: GmailRow[]; hideFilters?: boolean }) {
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [status, setStatus] = useState('')
  const [room, setRoom] = useState('')
  const [sandi, setSandi] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [label, setLabel] = useState('SALIN GMAIL')
  const today = dateKey(new Date())
  const normalizePassword = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^a-z0-9]/g, '')
  const passwordOptions = useMemo(() => {
    const unique = new Set<string>()
    for (const value of rows.map((row) => normalizePassword(row.sandi ?? ''))) {
      if (value) unique.add(value)
    }
    return [...unique].sort((a, b) => a.localeCompare(b))
  }, [rows])
  const filtered = useMemo(() => {
    if (hideFilters) return rows
    const end = dateFilter === 'today' ? today : dateFilter === 'yesterday' ? dateKey(shift(new Date(), 1)) : dateFilter === '7' ? today : dateFilter === '30' ? today : to || today
    const start = dateFilter === 'today' ? today : dateFilter === 'yesterday' ? end : dateFilter === '7' ? dateKey(shift(new Date(), 6)) : dateFilter === '30' ? dateKey(shift(new Date(), 29)) : from
    return rows.filter((row) => {
      const day = dateKey(new Date(row.createdAt))
      const dateOk = dateFilter === 'all' || (start && day >= start && day <= end)
      return dateOk && (!status || row.status === status) && (!room || (row.room || 'good') === room) && (!sandi || normalizePassword(row.sandi ?? '') === normalizePassword(sandi))
    })
  }, [dateFilter, from, hideFilters, room, rows, sandi, status, to, today])

  async function copy() {
    try {
      await navigator.clipboard.writeText(filtered.map((row) => row.gmail).join('\n'))
      setLabel(`${filtered.length} Gmail tersalin`)
    } catch {
      setLabel('Gagal menyalin')
    }
    setTimeout(() => setLabel('SALIN GMAIL'), 2000)
  }

  const small = `${inputCls} !h-9 !px-3 !py-2 !text-[13px] !rounded-xl w-full`

  return (
    <div className="flex flex-col gap-2">
      {!hideFilters && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Filter tanggal salin Gmail" value={dateFilter} onChange={(event) => setDateFilter(event.target.value as DateFilter)} className={small}>
              <option value="all">Semua tanggal</option><option value="today">Hari ini</option><option value="yesterday">Kemarin</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option><option value="custom">Custom date range</option>
            </select>
            <select aria-label="Filter status salin Gmail" value={status} onChange={(event) => setStatus(event.target.value)} className={small}>
              <option value="">Semua status</option><option>Menunggu</option><option>Dicek</option><option>Disetujui</option><option>Ditolak</option><option>Dikembalikan</option>
            </select>
            <select aria-label="Filter room salin Gmail" value={room} onChange={(event) => setRoom(event.target.value)} className={small}>
              <option value="">Semua room</option><option value="good">Gmail Good</option><option value="captcha">Gmail Captcha</option>
            </select>
            <select aria-label="Pilih password salin Gmail" value={sandi} onChange={(event) => setSandi(event.target.value)} className={small}>
              <option value="">Semua password</option>
              {passwordOptions.map((password) => <option key={password} value={password}>{password}</option>)}
            </select>
          </div>
          {dateFilter === 'custom' && <div className="grid grid-cols-2 gap-2"><input aria-label="Tanggal mulai" type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={small} /><input aria-label="Tanggal akhir" type="date" value={to} onChange={(event) => setTo(event.target.value)} className={small} /></div>}
        </>
      )}
      <Button variant="outline" onClick={copy} disabled={!filtered.length} className="!h-9 !px-4 !py-2 !text-[13px] !rounded-full ml-auto">{label} ({filtered.length})</Button>
    </div>
  )
}

export function CopyGmailButtonLegacy({ gmails }: { gmails: string[] }) {
  return <CopyGmailButton rows={gmails.map((gmail) => ({ gmail, createdAt: new Date().toISOString(), status: '' }))} />
}

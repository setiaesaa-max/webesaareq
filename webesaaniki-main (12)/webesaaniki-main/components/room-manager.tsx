'use client'

import { useActionState, useMemo, useState } from 'react'
import { SubmitButton } from '@/components/action-form'
import { bulkRate, bulkReturn, bulkRoom, tambahGmailCaptcha, type ActionState } from '@/lib/actions'
import { inputCls } from '@/lib/format'

type Row = { id: number; gmail: string; room: string; sandi?: string; rate: number; status: string; created_at: string }

function Result({ state }: { state: ActionState }) {
  return state?.msg ? <p aria-live="polite" className={state.ok ? 'text-sm text-primary' : 'text-sm text-destructive'}>{state.msg}</p> : null
}

export function CaptchaAddForm() {
  const [state, action] = useActionState(tambahGmailCaptcha, null)
  return <form action={action} className="flex flex-col gap-3"><textarea name="gmail" rows={8} required placeholder="Tempel Gmail 1 per baris" className={`${inputCls} font-mono`} /><SubmitButton pendingText="Menambahkan...">+ Tambah Gmail Captcha</SubmitButton><Result state={state} /></form>
}

export function RoomManager({ rows, room, passwords = [] }: { rows: Row[]; room: 'good' | 'captcha'; passwords?: string[] }) {
  const [selected, setSelected] = useState<number[]>([])
  const [password, setPassword] = useState('')
  const [date, setDate] = useState('')
  const [rate, setRate] = useState('')
  const ids = useMemo(() => selected.join(','), [selected])
  const [roomState, roomAction] = useActionState(bulkRoom, null)
  const [rateState, rateAction] = useActionState(bulkRate, null)
  const [returnState, returnAction] = useActionState(bulkReturn, null)
  const visible = rows.filter((row) => {
    const createdAt = new Date(row.created_at)
    const wibDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(createdAt)
    return row.room === room && (!password || row.sandi?.trim() === password.trim()) && (!date || wibDate === date)
  })
  const toggleAll = () => setSelected(selected.length === visible.length ? [] : visible.map((row) => row.id))
  return <div className="flex flex-col gap-4"><div className="flex flex-wrap items-center gap-2">{passwords.length > 0 && <select value={password} onChange={(event) => { setPassword(event.target.value); setSelected([]) }} className={`${inputCls} min-w-48`} aria-label="Filter password"><option value="">Semua password</option>{passwords.map((item) => <option key={item} value={item}>{item}</option>)}</select>}<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setSelected([]) }} className={inputCls} aria-label="Filter tanggal" title="Filter tanggal" /><button type="button" onClick={toggleAll} className="rounded-lg border px-3 py-2 text-sm">{selected.length === visible.length ? 'Deselect All' : 'Select All'}</button><span className="text-sm text-muted-foreground">{selected.length} dipilih</span><form action={roomAction} className="flex gap-2"><input type="hidden" name="ids" value={ids} /><input type="hidden" name="room" value={room === 'good' ? 'captcha' : 'good'} /><SubmitButton disabled={!selected.length}>{room === 'good' ? 'Pindahkan ke Captcha' : 'Pindahkan ke Gmail Good'}</SubmitButton></form><form action={rateAction} className="flex gap-2"><input type="hidden" name="ids" value={ids} /><input name="rate" type="number" min="1" value={rate} onChange={(event) => setRate(event.target.value)} placeholder="Rate baru" className={`${inputCls} w-32`} /><SubmitButton disabled={!selected.length}>Ubah Rate Massal</SubmitButton></form></div><form action={returnAction} className="flex flex-wrap items-center gap-2"><input type="hidden" name="ids" value={ids} /><select name="allowResubmit" defaultValue="false" className={inputCls} aria-label="Izin setor ulang"><option value="false">Kembalikan, tidak boleh setor ulang</option><option value="true">Kembalikan, boleh setor ulang</option></select><SubmitButton disabled={!selected.length}>Kembalikan ke Penyetor</SubmitButton></form><Result state={roomState} /><Result state={rateState} /><Result state={returnState} /><div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead><tr className="text-left text-xs uppercase text-muted-foreground"><th className="px-4 py-3"><input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={toggleAll} aria-label="Pilih semua Gmail" /></th><th className="px-4 py-3">Gmail</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{visible.map((row) => <tr key={row.id} className="border-t"><td className="px-4 py-3"><input type="checkbox" checked={selected.includes(row.id)} onChange={() => setSelected((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])} aria-label={`Pilih ${row.gmail}`} /></td><td className="px-4 py-3">{row.gmail}</td><td className="px-4 py-3">Rp{row.rate.toLocaleString('id-ID')}</td><td className="px-4 py-3">{row.status}</td></tr>)}</tbody></table></div></div>
}

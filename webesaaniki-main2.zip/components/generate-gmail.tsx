'use client'

import { useEffect, useState } from 'react'
import { Copy, Sparkles } from 'lucide-react'
import { useActionState } from 'react'
import { deleteAllGeneratedGmail, deleteGeneratedGmail, generateGmail, type ActionState } from '@/lib/actions'
import { Button } from '@/components/ui/button'
import { inputCls } from '@/lib/format'

export type GmailStatus = 'login' | 'unregistered' | 'captcha' | 'disabled' | 'failed' | 'system_error' | 'resubmit' | 'disetor'

const checkerStatusToGmailStatus = (status: string): GmailStatus => {
  const normalized = status.trim().toLowerCase().replace(/[^a-z]/g, '')
  if (normalized === 'unregistered') return 'unregistered'
  if (normalized === 'captcha') return 'captcha'
  if (normalized === 'disabled') return 'disabled'
  if (normalized === 'failed') return 'failed'
  if (normalized === 'login' || normalized.includes('login')) return 'login'
  return 'system_error'
}

export function GenerateGmail({ open, required, dailyLimit, used, initialGmails, initialStatuses }: { open: boolean; required: boolean; dailyLimit: number; used: number; initialGmails: string[]; initialStatuses: Record<string, GmailStatus> }) {
  const [state, formAction] = useActionState<ActionState, FormData>(generateGmail, null)
  const [deleteState, deleteAction] = useActionState<ActionState, FormData>(deleteGeneratedGmail, null)
  const [deleteAllState, deleteAllAction] = useActionState<ActionState, FormData>(deleteAllGeneratedGmail, null)
  const [copiedGmail, setCopiedGmail] = useState<string | null>(null)
  const [generated, setGenerated] = useState(initialGmails)
  const [statuses, setStatuses] = useState<Record<string, GmailStatus>>(initialStatuses)
  useEffect(() => {
    const handleChecked = (event: Event) => {
      const detail = (event as CustomEvent<{ submitted?: string[]; rejected?: { gmail: string; status: string }[] }>).detail ?? {}
      setStatuses((current) => {
        const next = { ...current }
        for (const gmail of detail.submitted ?? []) next[gmail] = 'disetor'
        for (const item of detail.rejected ?? []) next[item.gmail] = checkerStatusToGmailStatus(item.status)
        return next
      })
    }
    window.addEventListener('generated-gmail-checked', handleChecked)
    return () => window.removeEventListener('generated-gmail-checked', handleChecked)
  }, [])
  useEffect(() => {
    if (state?.data?.length) setGenerated((current) => [...state.data!, ...current.filter((gmail) => !state.data!.includes(gmail))])
    if (state?.removed?.length) setGenerated((current) => current.filter((gmail) => !state.removed!.includes(gmail)))
    if (deleteState?.removed?.length) setGenerated((current) => current.filter((gmail) => !deleteState.removed!.includes(gmail)))
    if (deleteAllState?.ok) setGenerated([])
  }, [state, deleteState, deleteAllState])
  const visibleGenerated = state?.data?.length ? [...state.data, ...generated.filter((gmail) => !state.data!.includes(gmail))] : generated
  const remaining = state?.remaining ?? (dailyLimit > 0 ? Math.max(0, dailyLimit - used) : null)
  const statusLabel = (status: GmailStatus) => ({ unregistered: 'Unregistered', captcha: 'Captcha', disabled: 'Disabled', failed: 'Gagal', system_error: 'Error sistem · ulang', resubmit: 'Bisa setor ulang', login: 'Login', disetor: 'Disetor' })[status]

  const copyOne = async (gmail: string) => {
    await navigator.clipboard.writeText(gmail)
    setCopiedGmail(gmail)
    window.setTimeout(() => setCopiedGmail(null), 1600)
  }

  const copyAll = async () => {
    await navigator.clipboard.writeText(visibleGenerated.join('\n'))
    setCopiedGmail('__all__')
    window.setTimeout(() => setCopiedGmail(null), 1600)
  }
  return (
    <section className="glass rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="size-5 text-primary" /> Generate Gmail</h2><p className="mt-1 text-sm text-muted-foreground">{required ? 'Gmail hasil generate wajib digunakan saat setoran.' : 'Buat Gmail unik untuk kebutuhan setoran.'}</p></div>
        <span className="rounded-full border px-3 py-1 text-xs font-medium">{!open ? 'Ditutup' : remaining === null ? 'Tanpa batas' : `Sisa ${remaining}`}</span>
      </div>
      {open ? <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-end"><label className="flex flex-1 flex-col gap-1.5 text-sm">Jumlah Gmail<input name="amount" type="number" min={1} max={100} defaultValue={10} className={inputCls} /></label><Button type="submit" disabled={remaining !== null && remaining < 1}>Generate</Button></form> : <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Fitur sedang ditutup admin.</p>}
      {state?.msg && <p role="status" className="mt-3 rounded-xl border px-4 py-3 text-sm">{state.msg}</p>}
      {(deleteState?.msg || deleteAllState?.msg) && <p role="status" className="mt-3 rounded-xl border px-4 py-3 text-sm">{deleteState?.msg || deleteAllState?.msg}</p>}
      {visibleGenerated.length > 0 && <div className="mt-4 space-y-2"><div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={copyAll}><Copy className="mr-1 size-3.5" />{copiedGmail === '__all__' ? 'Tersalin' : 'Salin Semua'}</Button><form action={deleteAllAction}><Button type="submit" variant="destructive" size="sm">Hapus Semua</Button></form></div><div className="space-y-1.5">{visibleGenerated.map((gmail) => <div key={gmail} className="flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] sm:text-xs"><span className="min-w-0 flex-1 truncate font-mono text-[10px] leading-tight sm:text-xs">{gmail}</span>{statuses[gmail] && <span className={`shrink-0 text-[10px] font-semibold ${statuses[gmail] === 'disetor' || statuses[gmail] === 'login' ? 'text-emerald-400' : 'text-rose-400'}`}>{statuses[gmail] === 'disetor' || statuses[gmail] === 'login' ? 'Disetor' : statusLabel(statuses[gmail])}</span>}<Button type="button" variant="ghost" size="sm" className="h-6 shrink-0 px-1.5 text-[10px]" onClick={() => copyOne(gmail)}><Copy className="mr-1 size-3.5" />{copiedGmail === gmail ? 'Tersalin' : 'Salin'}</Button><form action={deleteAction}><input type="hidden" name="gmail" value={gmail} /><Button type="submit" variant="ghost" size="sm" className="h-6 shrink-0 px-1.5 text-[10px]">Hapus</Button></form></div>)}</div></div>}
    </section>
  )
}

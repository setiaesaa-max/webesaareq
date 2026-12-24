'use client'

import { useState } from 'react'
import { inputCls } from '@/lib/format'

export function ReferralVerification({ verified }: { verified: boolean }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [saved, setSaved] = useState(verified)

  async function sendCode() {
    setSending(true); setMessage('')
    const response = await fetch('/api/auth/send-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })
    const result = await response.json(); setMessage(result.error ?? 'Kode terkirim'); setSending(false)
  }
  async function verify() {
    setSending(true); setMessage('')
    const response = await fetch('/api/auth/verify-account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code }) })
    const result = await response.json(); setMessage(result.error ?? 'Gmail berhasil diverifikasi'); setSaved(Boolean(result.ok)); setSending(false)
    if (result.ok) window.location.reload()
  }
  if (saved) return null
  return <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm"><strong>Verifikasi Gmail untuk membuka kode referral</strong><div className="flex flex-col gap-2 sm:flex-row"><input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@gmail.com" /><input className={inputCls} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kode 6 digit" /><button type="button" onClick={sendCode} disabled={sending || !email} className="rounded-xl bg-primary px-3 py-2 font-semibold text-primary-foreground">{sending ? '...' : 'Kirim kode'}</button><button type="button" onClick={verify} disabled={sending || !email || code.length !== 6} className="rounded-xl border border-primary/30 px-3 py-2 font-semibold text-primary">Verifikasi</button></div>{message && <span className="text-xs text-muted-foreground">{message}</span>}</div>
}

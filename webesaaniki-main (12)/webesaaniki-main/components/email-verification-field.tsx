'use client'

import { useState } from 'react'
import { inputCls } from '@/lib/format'

export function EmailVerificationField({ required = false }: { required?: boolean }) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  async function sendCode() {
    setSending(true)
    setMessage('')
    const response = await fetch('/api/auth/send-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })
    const result = await response.json()
    setMessage(result.error ?? 'Kode terkirim ke Gmail')
    setSending(false)
  }

  return (
    <div className="flex flex-col gap-2 text-sm font-medium">
      Gmail {required ? '(wajib jika memakai kode referral)' : '(opsional)'}
      <input name="email" type="email" required={required} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="nama@gmail.com" className={inputCls} />
      <div className="flex gap-2">
        <input name="verificationCode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required={required} placeholder={required ? 'Kode 6 digit (wajib)' : 'Kode 6 digit (opsional)'} className={`${inputCls} min-w-0 flex-1`} />
        <button type="button" onClick={sendCode} disabled={sending || !email} className="shrink-0 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary disabled:opacity-50">
          {sending ? 'Mengirim...' : 'Kirim kode'}
        </button>
      </div>
      {message && <span className="text-xs text-muted-foreground">{message}</span>}
    </div>
  )
}

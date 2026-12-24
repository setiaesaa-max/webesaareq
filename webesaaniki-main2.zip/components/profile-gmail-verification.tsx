'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { inputCls } from '@/lib/format'

export function ProfileGmailVerification({ currentEmail }: { currentEmail: string | null }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [hasError, setHasError] = useState(false)

  async function sendCode() {
    const normalized = email.trim().toLowerCase()
    if (!normalized) return
    if (currentEmail && normalized === currentEmail.toLowerCase()) {
      setHasError(false)
      setMessage('Gmail ini sudah terverifikasi.')
      return
    }

    setSending(true)
    setMessage('')
    setHasError(false)
    try {
      const response = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: normalized }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Kode gagal dikirim.')
      setCodeSent(true)
      setMessage('Kode verifikasi telah dikirim ke Gmail tersebut.')
    } catch (error) {
      setCodeSent(false)
      setHasError(true)
      setMessage(error instanceof Error ? error.message : 'Kode gagal dikirim.')
    } finally {
      setSending(false)
    }
  }

  async function verifyCode() {
    const normalized = email.trim().toLowerCase()
    if (!normalized || code.length !== 6) return
    setSending(true)
    setMessage('')
    setHasError(false)
    try {
      const response = await fetch('/api/auth/verify-account', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: normalized, code }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Verifikasi gagal.')
      setMessage('Gmail berhasil diverifikasi.')
      setEmail('')
      setCode('')
      setCodeSent(false)
      router.refresh()
    } catch (error) {
      setHasError(true)
      setMessage(error instanceof Error ? error.message : 'Verifikasi gagal.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Gmail saat ini</p>
        {currentEmail ? (
          <p className="mt-2 flex flex-wrap items-center gap-2 font-medium">
            <span>{currentEmail}</span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-xs font-semibold text-emerald-300">Terverifikasi</span>
          </p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Belum ada Gmail terverifikasi.</p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div>
          <h3 className="font-semibold">{currentEmail ? 'Ubah Gmail' : 'Verifikasi Gmail'}</h3>
          <p className="mt-1 text-sm text-muted-foreground">Kami mengirim kode 6 digit ke Gmail baru. Gmail saat ini tetap aktif sampai perubahan berhasil.</p>
        </div>
        <label htmlFor="profile-gmail" className="flex flex-col gap-1.5 text-sm">
          Gmail baru
          <input
            id="profile-gmail"
            className={inputCls}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              setCode('')
              setCodeSent(false)
              setMessage('')
            }}
            placeholder="nama@gmail.com"
          />
        </label>
        {codeSent && (
          <label htmlFor="profile-gmail-code" className="flex flex-col gap-1.5 text-sm">
            Kode verifikasi
            <input
              id="profile-gmail-code"
              className={inputCls}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6 digit"
            />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={sending || !email.trim()}
            className="rounded-xl bg-primary px-3.5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? 'Memproses…' : codeSent ? 'Kirim ulang kode' : 'Kirim kode'}
          </button>
          {codeSent && (
            <button
              type="button"
              onClick={() => void verifyCode()}
              disabled={sending || code.length !== 6}
              className="rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Verifikasi Gmail
            </button>
          )}
        </div>
        <p role="status" aria-live="polite" className={`min-h-5 text-xs ${hasError ? 'text-rose-300' : 'text-muted-foreground'}`}>{message}</p>
      </div>
    </div>
  )
}

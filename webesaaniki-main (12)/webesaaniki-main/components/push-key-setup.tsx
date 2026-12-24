'use client'

import { useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'

type KeyPair = { publicKey: string; privateKey: string }

function decodeBase64Url(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const binary = window.atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function encodeBase64Url(value: Uint8Array) {
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function generateVapidKeyPair(): Promise<KeyPair> {
  const pair = await window.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const publicJwk = await window.crypto.subtle.exportKey('jwk', pair.publicKey)
  const privateJwk = await window.crypto.subtle.exportKey('jwk', pair.privateKey)
  if (!publicJwk.x || !publicJwk.y || !privateJwk.d) throw new Error('Key tidak dapat diekspor')

  const x = decodeBase64Url(publicJwk.x)
  const y = decodeBase64Url(publicJwk.y)
  if (x.length !== 32 || y.length !== 32) throw new Error('Ukuran key tidak valid')

  const publicBytes = new Uint8Array(65)
  publicBytes[0] = 4
  publicBytes.set(x, 1)
  publicBytes.set(y, 33)
  return { publicKey: encodeBase64Url(publicBytes), privateKey: privateJwk.d }
}

export function PushKeySetup({ configured }: { configured: boolean }) {
  const [keys, setKeys] = useState<KeyPair | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<'public' | 'private' | null>(null)
  const [message, setMessage] = useState('')

  async function generate() {
    setBusy(true)
    setMessage('')
    try {
      setKeys(await generateVapidKeyPair())
      setCopied(null)
      setMessage('Pasangan VAPID dibuat di browser ini dan tidak dikirim ke server.')
    } catch {
      setMessage('Browser tidak dapat membuat key. Coba browser terbaru dengan koneksi HTTPS.')
    } finally {
      setBusy(false)
    }
  }

  async function copyKey(kind: 'public' | 'private') {
    const value = kind === 'public' ? keys?.publicKey : keys?.privateKey
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      setMessage(kind === 'private' ? 'Private key disalin. Simpan sebagai secret di Vars.' : 'Public key disalin.')
    } catch {
      setMessage('Penyalinan gagal. Pilih dan salin key secara manual.')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {configured
          ? 'Web Push siap. Jangan ganti pasangan key setelah member berlangganan; perangkat perlu berlangganan ulang jika key berubah.'
          : 'Buat pasangan VAPID satu kali, lalu simpan public dan private key sebagai variabel proyek. Private key hanya dibuat di browser ini dan tidak dikirim ke server.'}
      </p>
      {!configured && (
        <>
          <Button type="button" variant="outline" onClick={generate} disabled={busy}>
            <KeyRound data-icon="inline-start" />
            {busy ? 'Membuat key...' : 'Buat pasangan VAPID'}
          </Button>
          {keys && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">VAPID_PUBLIC_KEY</span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => copyKey('public')}>
                    {copied === 'public' ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
                    {copied === 'public' ? 'Tersalin' : 'Salin'}
                  </Button>
                </div>
                <code className="break-all rounded-lg border border-white/10 bg-black/20 p-3 font-mono text-xs">{keys.publicKey}</code>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">VAPID_PRIVATE_KEY</span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => copyKey('private')}>
                    {copied === 'private' ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
                    {copied === 'private' ? 'Tersalin' : 'Salin'}
                  </Button>
                </div>
                <code className="break-all rounded-lg border border-white/10 bg-black/20 p-3 font-mono text-xs">{keys.privateKey}</code>
              </div>
            </div>
          )}
          <ol className="list-inside list-decimal text-xs text-muted-foreground">
            <li>Simpan public dan private key di Settings → Vars untuk Development, Preview, dan Production.</li>
            <li>Isi VAPID_SUBJECT dengan URL HTTPS situs atau alamat email yang bisa dihubungi, misalnya mailto:admin@domain-anda.com.</li>
            <li>Jangan kirim atau tempel private key ke chat.</li>
          </ol>
        </>
      )}
      {message && <p role="status" aria-live="polite" className="text-xs text-muted-foreground">{message}</p>}
    </div>
  )
}

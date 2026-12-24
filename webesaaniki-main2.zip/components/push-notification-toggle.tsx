'use client'

import { useEffect, useState } from 'react'
import { Bell, BellOff, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

function decodeVapidKey(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const binary = window.atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer as ArrayBuffer
}

const deniedPermissionHelp = 'Izin situs masih diblokir. Buka Setelan situs untuk esaasetiaweb.com, ubah Notifikasi menjadi Izinkan, lalu muat ulang halaman.'

export function PushNotificationToggle({ publicKey }: { publicKey: string | null }) {
  const [capability, setCapability] = useState<'checking' | 'ready' | 'unsupported'>('checking')
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission | 'unknown'>('unknown')
  const [needsHomeScreen, setNeedsHomeScreen] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    if (!supported) {
      setCapability('unsupported')
      return
    }

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    setNeedsHomeScreen(isIOS && !standalone)
    setPermission(Notification.permission)

    let mounted = true
    navigator.serviceWorker
      .getRegistration('/')
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => {
        if (mounted) {
          setEnabled(Boolean(subscription))
          setCapability('ready')
        }
      })
      .catch(() => {
        if (mounted) setCapability('ready')
      })

    return () => {
      mounted = false
    }
  }, [])

  async function toggleSubscription() {
    if (busy || capability !== 'ready') return
    if (!enabled && (!publicKey || needsHomeScreen)) return

    setBusy(true)
    setMessage('')
    try {
      if (enabled) {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
        const existing = await registration.pushManager.getSubscription()
        if (existing) {
          const response = await fetch('/api/push/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: existing.endpoint }),
          })
          if (!response.ok) throw new Error('Notifikasi belum dapat dimatikan. Coba lagi.')
          await existing.unsubscribe()
        }
        setEnabled(false)
        setMessage('Notifikasi HP dimatikan di perangkat ini.')
        return
      }

      let currentPermission = Notification.permission
      if (currentPermission === 'denied') {
        setPermission('denied')
        setMessage(deniedPermissionHelp)
        return
      }
      if (currentPermission === 'default') currentPermission = await Notification.requestPermission()
      setPermission(currentPermission)
      if (currentPermission !== 'granted') {
        setMessage(currentPermission === 'denied' ? deniedPermissionHelp : 'Izin notifikasi belum diberikan.')
        return
      }

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      const existing = await registration.pushManager.getSubscription()
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey!),
      })
      const response = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      })
      if (!response.ok) {
        if (!existing) await subscription.unsubscribe()
        throw new Error('Pendaftaran notifikasi gagal. Coba lagi.')
      }

      setEnabled(true)
      setMessage('Notifikasi HP berhasil diaktifkan di perangkat ini.')
    } catch {
      setMessage('Notifikasi belum dapat diatur. Periksa koneksi lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  const buttonDisabled = busy || capability !== 'ready' || !publicKey || needsHomeScreen
  const description = capability === 'unsupported'
    ? 'Browser ini belum mendukung notifikasi push.'
    : needsHomeScreen
      ? 'Di iPhone/iPad, tambahkan EsaaSetia ke Layar Utama lalu buka aplikasi dari ikon tersebut untuk mengaktifkan notifikasi.'
      : permission === 'denied'
        ? deniedPermissionHelp
        : enabled
          ? 'Notifikasi aktif di perangkat ini.'
          : publicKey
            ? 'Aktifkan untuk menerima pengumuman, info setoran dibuka, dan kabar penarikan.'
            : 'Notifikasi HP belum siap. Admin perlu menyelesaikan konfigurasi push.'

  if (capability === 'checking') return null

  if (enabled) {
    return (
      <div>
        {message && <p role="status" aria-live="polite" className="sr-only">{message}</p>}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Matikan notifikasi di perangkat ini"
          title="Matikan notifikasi"
          disabled={busy}
          onClick={toggleSubscription}
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <BellOff />}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={buttonDisabled}
        onClick={toggleSubscription}
        aria-describedby={buttonDisabled || permission === 'denied' ? 'push-notification-description' : undefined}
      >
        {busy ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <Bell data-icon="inline-start" />}
        {busy ? 'Memproses...' : 'Aktifkan notifikasi'}
      </Button>
      {message ? (
        <p role="status" aria-live="polite" className="max-w-52 text-right text-xs text-muted-foreground">{message}</p>
      ) : (buttonDisabled || permission === 'denied') ? (
        <p id="push-notification-description" className="max-w-52 text-right text-xs text-muted-foreground">{description}</p>
      ) : null}
    </div>
  )
}

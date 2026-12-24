'use client'

import { useEffect, useRef, useState } from 'react'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { inputCls } from '@/lib/format'
import { simpanProfil } from '@/lib/actions'

type Account = { name: string; number: string } | null
type Props = {
  userId: number
  username: string
  accounts: { DANA: Account; SeaBank: Account }
  initialHasAvatar: boolean
  avatarUploadToken: string
}

export function ProfileEditor({ userId, username, accounts, initialHasAvatar, avatarUploadToken }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [avatarVersion, setAvatarVersion] = useState(0)
  const [hasAvatar, setHasAvatar] = useState(initialHasAvatar)
  const [avatarError, setAvatarError] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')

  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  async function uploadPhoto(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setUploadMessage('Ukuran foto maksimal 5 MB.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadMessage('Gunakan file JPG, PNG, atau WebP.')
      return
    }

    setPreviewUrl(URL.createObjectURL(file))
    setAvatarError(false)
    setUploadMessage('')
    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch('/api/profile/avatar', {
        method: 'POST',
        headers: { 'x-avatar-upload-token': avatarUploadToken },
        body: formData,
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'Foto profil gagal disimpan.')
      setPreviewUrl(null)
      setAvatarVersion(Date.now())
      setHasAvatar(true)
      window.dispatchEvent(new Event('avatar-updated'))
      setAvatarError(false)
      setUploadMessage('Foto profil berhasil diperbarui dan tampil di leaderboard.')
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'Foto profil gagal disimpan.')
    } finally {
      setUploading(false)
    }
  }

  const avatarSrc = previewUrl ?? (hasAvatar ? `/api/profile/avatar?userId=${userId}&v=${avatarVersion}` : null)

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-2xl border border-white/8 bg-white/[0.025] p-4 sm:flex-row sm:items-center">
        <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-primary/30 to-accent/15 font-display text-xl font-bold text-foreground">
          {avatarSrc && !avatarError ? (
            <img
              key={avatarSrc}
              src={avatarSrc}
              alt={`Foto profil ${username}`}
              className="absolute inset-0 size-full object-cover"
              onError={() => setAvatarError(true)}
            />
          ) : (
            <span aria-hidden="true">{username.slice(0, 2).toUpperCase()}</span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="font-semibold">Foto profil</h3>
          <p className="text-sm text-muted-foreground">JPG, PNG, atau WebP hingga 5 MB. Foto ini juga tampil pada leaderboard.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Pilih foto profil"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void uploadPhoto(file)
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? 'Mengunggah…' : 'Pilih foto'}
            </button>
            <span role="status" aria-live="polite" className="text-xs text-muted-foreground">{uploadMessage}</span>
          </div>
        </div>
      </section>

      <ActionForm action={simpanProfil} className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-4 rounded-2xl border border-white/8 bg-white/[0.025] p-4">
          <legend className="px-1 font-semibold">DANA</legend>
          <label className="flex flex-col gap-1.5 text-sm">
            Nama pemilik
            <input name="danaName" type="text" maxLength={80} autoComplete="name" defaultValue={accounts.DANA?.name ?? ''} placeholder="Nama sesuai akun DANA" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Nomor DANA
            <input name="danaNumber" type="text" inputMode="numeric" pattern="[0-9]{8,20}" maxLength={20} defaultValue={accounts.DANA?.number ?? ''} placeholder="08xxxxxxxxxx" className={inputCls} />
          </label>
        </fieldset>

        <fieldset className="flex flex-col gap-4 rounded-2xl border border-white/8 bg-white/[0.025] p-4">
          <legend className="px-1 font-semibold">SeaBank</legend>
          <label className="flex flex-col gap-1.5 text-sm">
            Nama pemilik
            <input name="seabankName" type="text" maxLength={80} autoComplete="name" defaultValue={accounts.SeaBank?.name ?? ''} placeholder="Nama sesuai rekening SeaBank" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Nomor rekening
            <input name="seabankNumber" type="text" inputMode="numeric" pattern="[0-9]{8,20}" maxLength={20} defaultValue={accounts.SeaBank?.number ?? ''} placeholder="8–20 digit" className={inputCls} />
          </label>
        </fieldset>

        <p className="text-xs text-muted-foreground">Isi nama dan nomor secara bersamaan. Kosongkan keduanya untuk menghapus rekening tersimpan.</p>
        <SubmitButton size="lg" className="self-start" pendingText="Menyimpan…">Simpan profil</SubmitButton>
      </ActionForm>
    </div>
  )
}

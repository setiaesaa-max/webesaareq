"use client"

import { PlayCircle, Trash2, UploadCloud, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { deleteVideo, fetcher, uploadVideo, VIDEOS_KEY, type VideosData } from './video-api'

const SLOT = 'tutorial' as const

// Tombol melayang kanan-bawah (semua halaman) untuk Video Tutorial.
export function TutorialVideoButton() {
  const { data, mutate } = useSWR<VideosData>(VIDEOS_KEY, fetcher, { revalidateOnFocus: false })
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!data) return null
  const { isAdmin } = data
  const video = data.videos.tutorial
  if (!video && !isAdmin) return null // user biasa: sembunyi jika belum ada video

  async function onPick(file: File | undefined) {
    if (!file) return
    setError('')
    try {
      setProgress(0)
      await uploadVideo(SLOT, file, setProgress)
      await mutate()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload gagal. Coba lagi.')
    } finally {
      setProgress(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function onDelete() {
    setError('')
    setDeleting(true)
    try {
      await deleteVideo(SLOT)
      setConfirmDelete(false)
      await mutate({ isAdmin, videos: { ...data!.videos, tutorial: null } }, { revalidate: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus video.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        className="fixed right-4 z-50 flex items-center gap-2 rounded-full border border-white/20 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground opacity-50 shadow-lg backdrop-blur transition-opacity hover:opacity-100 focus-visible:opacity-100"
      >
        <PlayCircle className="size-5" />
        {video ? 'Video Tutorial' : 'Upload Tutorial'}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Video tutorial"
        >
          <div
            className="relative w-full max-w-3xl rounded-2xl border border-white/10 bg-background p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup"
              className="absolute -top-3 -right-3 rounded-full bg-white/10 p-2 text-foreground backdrop-blur hover:bg-white/20"
            >
              <X className="size-4" />
            </button>

            {video ? (
              <video src={video.url} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">Belum ada video tutorial.</p>
            )}

            {isAdmin && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
                <input
                  ref={fileRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={(e) => onPick(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={progress !== null || deleting}
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
                >
                  <UploadCloud className="size-4" />
                  {progress !== null ? `Mengunggah… ${progress}%` : video ? 'Ganti Video' : 'Upload Video'}
                </button>

                {video && !confirmDelete && (
                  <button
                    type="button"
                    disabled={progress !== null || deleting}
                    onClick={() => setConfirmDelete(true)}
                    className="flex items-center gap-2 rounded-lg bg-red-500/20 px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-500/30 disabled:opacity-60"
                  >
                    <Trash2 className="size-4" />
                    Hapus
                  </button>
                )}

                {video && confirmDelete && (
                  <>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={onDelete}
                      className="flex items-center gap-2 rounded-lg bg-red-500 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                    >
                      <Trash2 className="size-4" />
                      {deleting ? 'Menghapus…' : 'Ya, hapus video'}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg bg-white/10 px-3 py-2 text-sm font-medium hover:bg-white/20 disabled:opacity-60"
                    >
                      Batal
                    </button>
                  </>
                )}

                {error && <p className="w-full text-sm text-red-400">{error}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

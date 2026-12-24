'use client'

import { useState } from 'react'
import { Globe, Lock, Send, Sparkles } from 'lucide-react'
import { ActionForm } from '@/components/action-form'
import { GmailTextarea } from '@/components/gmail-textarea'
import { SetoranConfirmSubmit } from '@/components/setoran-confirm-submit'
import { kirimSetoran } from '@/lib/actions'
import { inputCls } from '@/lib/format'
import { cn } from '@/lib/utils'

type Mode = 'generate' | 'bebas'

const ROOMS: { mode: Mode; title: string; description: string; icon: typeof Sparkles }[] = [
  { mode: 'generate', title: 'Room Generate', description: 'Khusus Gmail hasil Generate Gmail akun kamu. Gmail di luar hasil generate akan ditolak.', icon: Sparkles },
  { mode: 'bebas', title: 'Room Bebas', description: 'Bebas, Gmail apa saja boleh disetor selama sesuai rules.', icon: Globe },
]

// Satu form setoran dengan pemilih room (pilih salah satu). Room yang ditutup admin tidak bisa dipilih.
export function SetoranRoomForm({ generateOpen, bebasOpen, sandiList }: { generateOpen: boolean; bebasOpen: boolean; sandiList: string[] }) {
  const open: Record<Mode, boolean> = { generate: generateOpen, bebas: bebasOpen }
  const [selected, setSelected] = useState<Mode>(generateOpen || !bebasOpen ? 'generate' : 'bebas')
  const current = ROOMS.find((room) => room.mode === selected)!
  const currentOpen = open[selected]

  return (
    <ActionForm action={kirimSetoran} scrollToResult className="flex flex-col gap-5">
      <input type="hidden" name="mode" value={selected} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Pilih Room</legend>
        <div className="grid grid-cols-2 gap-3">
          {ROOMS.map(({ mode, title, icon: Icon }) => {
            const isOpen = open[mode]
            const active = selected === mode
            return (
              <label
                key={mode}
                className={cn(
                  'relative flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-center text-sm font-semibold transition-colors duration-200',
                  isOpen ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                  active ? 'border-primary bg-primary/15 text-foreground ring-1 ring-primary/50' : 'border-white/10 bg-white/5 text-muted-foreground',
                  isOpen && !active && 'hover:bg-white/10',
                )}
              >
                <input type="radio" name="room-pilihan" value={mode} checked={active} disabled={!isOpen} onChange={() => setSelected(mode)} className="sr-only" />
                <Icon className={cn('size-5', active ? 'text-primary' : '')} />
                {title}
                <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', isOpen ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-400/10 text-rose-300')}>
                  {!isOpen && <Lock className="size-3" />}
                  {isOpen ? 'Dibuka' : 'Ditutup'}
                </span>
              </label>
            )
          })}
        </div>
        <p className="text-sm text-muted-foreground text-pretty">{current.description}</p>
      </fieldset>

      {currentOpen ? (
        <>
          <GmailTextarea label="Daftar Gmail" />
          <label className="flex flex-col gap-2 text-sm font-medium">
            Password
            <select name="sandi" required defaultValue="" className={inputCls}>
              <option value="" disabled>
                Pilih password
              </option>
              {sandiList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <SetoranConfirmSubmit pendingText="Memasukkan ke antrian..." className="group sm:self-start">
            <Send data-icon="inline-start" className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            Kirim Setoran
          </SetoranConfirmSubmit>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          <Lock className="mt-0.5 size-4 shrink-0" />
          <span>Semua room setoran sedang ditutup oleh admin. Silakan kembali lagi nanti saat room dibuka.</span>
        </div>
      )}
    </ActionForm>
  )
}

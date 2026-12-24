'use client'

import { useState } from 'react'
import { Gift } from 'lucide-react'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { Button } from '@/components/ui/button'
import { tarikRewardReferral } from '@/lib/actions'
import { inputCls, rupiah } from '@/lib/format'

type Props = { available: number; target: number; active: number; minActive: number; reward: number; claimed: boolean; dana: { name: string; number: string } | null }

export function ReferralClaim({ available, target, active, minActive, reward, claimed, dana }: Props) {
  const [open, setOpen] = useState(false)
  if (claimed) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
        <Gift className="h-4 w-4 shrink-0" /> Reward referral sudah diklaim, tidak bisa klaim lagi.
      </div>
    )
  }
  const progress = Math.min(available, target)
  const activeProgress = Math.min(active, minActive)
  const ready = target > 0 && available >= target && active >= minActive
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Progres undangan</span>
        <span className="font-semibold">{progress}/{target} undangan</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${target ? (progress / target) * 100 : 0}%` }} />
      </div>
      {minActive > 0 && (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Teman sudah setor (disetujui)</span>
            <span className="font-semibold">{activeProgress}/{minActive} teman</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${(activeProgress / minActive) * 100}%` }} />
          </div>
        </>
      )}
      {!ready && (
        <p className="text-xs text-muted-foreground">
          {available < target ? `Undang ${target - available} orang lagi. ` : ''}
          {active < minActive ? `Butuh ${minActive - active} teman lagi yang setorannya disetujui. ` : ''}
          Setelah itu kamu bisa tarik {rupiah(reward)}.
        </p>
      )}
      {ready && !open && (
        <Button type="button" onClick={() => setOpen(true)} className="gap-2">
          <Gift className="h-4 w-4" /> Tarik Reward {rupiah(reward)}
        </Button>
      )}
      {ready && open && (
        <ActionForm action={tarikRewardReferral} className="flex flex-col gap-3">
          <p className="text-sm font-semibold">Penarikan Reward Referral · E-Wallet DANA</p>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Nomor DANA</span>
            <input name="nomor" type="tel" inputMode="numeric" required minLength={10} maxLength={15} defaultValue={dana?.number ?? ''} placeholder="08xxxxxxxxxx" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Nama pemilik DANA</span>
            <input name="nama" type="text" required maxLength={60} defaultValue={dana?.name ?? ''} placeholder="Nama sesuai akun DANA" className={inputCls} />
          </label>
          <p className="text-xs text-muted-foreground">Nominal: <b className="text-foreground">{rupiah(reward)}</b> · Keterangan: Reward Referral</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>Batal</Button>
            <SubmitButton pendingText="Mengirim..." className="flex-1">Kirim Penarikan</SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { inputCls } from '@/lib/format'
import type { ActionState } from '@/lib/actions'

type Account = { name: string; number: string } | null
type Props = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>
  balance: number
  accounts: { DANA: Account; SeaBank: Account }
}

export function WithdrawalForm({ action, balance, accounts }: Props) {
  const [method, setMethod] = useState('')
  const isSeaBank = method === 'SeaBank'
  const selectedAccount = method === 'DANA' ? accounts.DANA : method === 'SeaBank' ? accounts.SeaBank : null
  const hasAccounts = Boolean(accounts.DANA || accounts.SeaBank)

  return (
    <ActionForm action={action} noValidate className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm">
        Rekening tujuan tersimpan
        <select
          name="metode"
          required
          value={method}
          disabled={!hasAccounts}
          onChange={(event) => setMethod(event.target.value)}
          className={inputCls}
        >
          <option value="" disabled>Pilih rekening</option>
          {accounts.DANA && <option value="DANA">DANA · ••••{accounts.DANA.number.slice(-4)}</option>}
          {accounts.SeaBank && <option value="SeaBank">SeaBank · ••••{accounts.SeaBank.number.slice(-4)}</option>}
        </select>
      </label>

      {selectedAccount ? (
        <div className="rounded-xl border border-white/8 bg-white/[0.025] px-3.5 py-3 text-sm">
          <p className="font-medium">{selectedAccount.name}</p>
          <p className="mt-1 text-muted-foreground">{selectedAccount.number}</p>
        </div>
      ) : (
        <p className="rounded-xl border border-primary/15 bg-primary/[0.04] px-3.5 py-3 text-sm text-muted-foreground">
          {hasAccounts ? 'Pilih rekening yang akan menerima penarikan.' : 'Belum ada rekening tersimpan. Tambahkan rekening di halaman'}{' '}
          <Link href="/profil" className="font-semibold text-primary underline underline-offset-2">Profil</Link>.
        </p>
      )}

      <label className="flex flex-col gap-1.5 text-sm">
        Nominal (Rp)
        <input
          key={method}
          name="nominal"
          type="number"
          required
          step="1"
          inputMode="numeric"
          placeholder={isSeaBank ? 'Minimal Rp10.000' : 'Masukkan nominal'}
          onInvalid={(event) => {
            const input = event.currentTarget
            const amount = Number(input.value)
            input.setCustomValidity(
                isSeaBank && amount < 10000
                ? 'Minimum penarikan SeaBank adalah Rp10.000.'
                : !isSeaBank && amount < 1000
                  ? 'Minimum penarikan DANA adalah Rp1.000.'
                  : '',
            )
          }}
          onInput={(event) => event.currentTarget.setCustomValidity('')}
          aria-describedby="withdrawal-minimum"
          className={inputCls}
        />
      </label>
      <p id="withdrawal-minimum" className="text-sm text-muted-foreground">
        {isSeaBank ? 'Minimum penarikan SeaBank: Rp10.000' : 'Minimum penarikan DANA: Rp1.000'}
        {balance > 0 ? ` · Saldo maksimal ${new Intl.NumberFormat('id-ID').format(balance)}` : ''}
      </p>
      <SubmitButton size="lg" pendingText="Memproses..." className="self-start" disabled={!selectedAccount}>Tarik Saldo</SubmitButton>
    </ActionForm>
  )
}

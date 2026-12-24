'use client'

import { useState } from 'react'
import { EmailVerificationField } from '@/components/email-verification-field'
import { inputCls } from '@/lib/format'

export function SignupReferralFields({ lockedCode }: { lockedCode?: string }) {
  const [referralCode, setReferralCode] = useState(lockedCode ?? '')
  const hasReferral = referralCode.trim().length > 0

  return (
    <>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Kode referral {lockedCode ? '(terkunci dari link)' : '(opsional)'}
        <input
          name="referralCode"
          value={referralCode}
          onChange={(event) => !lockedCode && setReferralCode(event.target.value)}
          readOnly={Boolean(lockedCode)}
          autoComplete="off"
          placeholder="Masukkan kode pengundang"
          className={`${inputCls} ${lockedCode ? 'cursor-not-allowed border-primary/30 bg-primary/5 text-primary' : ''}`}
        />
        <span className="text-xs font-normal text-muted-foreground">
          {lockedCode ? 'Kode dari link referral sudah terkunci dan tidak dapat diubah.' : 'Jika menggunakan kode referral, wajib verifikasi Gmail terlebih dahulu.'}
        </span>
      </label>
      <EmailVerificationField required={hasReferral} />
    </>
  )
}

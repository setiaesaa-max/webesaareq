import type { Metadata } from 'next'
import { TopupClient } from '@/components/topup/topup-client'
import { PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'

export const metadata: Metadata = { title: 'Isi Saldo — Esaa Setia' }

export default async function Page() {
  await requireUser()
  return (
    <>
      <PageTitle sub="Satu saldo untuk Gmail Checker dan Nokos OTP. Semua isi saldo dan pemakaian tercatat di sini.">
        Isi Saldo
      </PageTitle>
      <TopupClient />
    </>
  )
}

import type { Metadata } from 'next'
import { NokosPortal } from '@/components/nokos/portal'
import '@/components/nokos/nokos.css'
import { requireUser } from '@/lib/auth'
import { isNokosAktif } from '@/lib/db'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Nokos — Esaa Setia' }

export default async function Page() {
  const user = await requireUser()
  if (!(await isNokosAktif())) redirect('/dashboard')
  return <NokosPortal name={user.username} email={user.username} admin={user.role === 'ADMIN'} />
}

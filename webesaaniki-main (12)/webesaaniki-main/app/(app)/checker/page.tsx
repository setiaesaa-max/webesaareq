import type { Metadata } from 'next'
import Link from 'next/link'
import { MailSearch, ShieldCheck } from 'lucide-react'
import { CheckerAdmin } from '@/components/checker/checker-admin'
import { CheckerClient } from '@/components/checker/checker-client'
import { CheckerHistory } from '@/components/checker/checker-history'
import { PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { getCheckerAdminData, getCheckerBalance, getCheckerHistory } from '@/lib/checker'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Gmail Checker — Esaa Setia' }
export const maxDuration = 300

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser()
  const isAdmin = user.role === 'ADMIN'
  const showAdmin = isAdmin && (await searchParams).tab === 'admin'

  const tabs = isAdmin && (
    <nav className="flex gap-2" aria-label="Menu Gmail Checker">
      {[
        { href: '/checker', label: 'Checker', icon: MailSearch, active: !showAdmin },
        { href: '/checker?tab=admin', label: 'Admin', icon: ShieldCheck, active: showAdmin },
      ].map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={cn(
            'flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors',
            t.active ? 'border-primary/40 bg-primary/15 text-foreground' : 'border-white/10 text-muted-foreground hover:text-foreground',
          )}
        >
          <t.icon className="size-4" /> {t.label}
        </Link>
      ))}
    </nav>
  )

  if (showAdmin) {
    const data = await getCheckerAdminData()
    return (
      <>
        <PageTitle sub="Ringkasan bisnis dan riwayat pemakaian Gmail Checker semua user.">Admin Gmail Checker</PageTitle>
        {tabs}
        <CheckerAdmin data={data} />
      </>
    )
  }

  const [balance, history] = await Promise.all([getCheckerBalance(), getCheckerHistory()])
  const latestResults = history[0]?.results ?? []

  return (
    <>
      <PageTitle sub="Cek status Gmail secara massal: login, captcha, verify, unregistered, disabled.">Gmail Checker</PageTitle>
      {tabs}
      <CheckerClient initialBalance={balance} initialResults={latestResults} />
      <CheckerHistory rows={history} />
    </>
  )
}

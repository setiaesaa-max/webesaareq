import { Banknote, Wallet } from 'lucide-react'
import { CountUp } from '@/components/count-up'
import { WithdrawalForm } from '@/components/withdrawal-form'
import { Card, PageTitle } from '@/components/ui-kit'
import { tarik } from '@/lib/actions'
import { requireUser } from '@/lib/auth'
import { getPayoutAccounts } from '@/lib/payout-accounts'

export default async function Page() {
  const user = await requireUser()
  const payoutAccounts = await getPayoutAccounts(user.id)
  return (
    <>
      <PageTitle sub="Pilih rekening tersimpan untuk mencairkan saldo">Penarikan</PageTitle>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className="gradient-border relative isolate flex h-fit animate-fade-up flex-col gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-primary/25 via-background/40 to-accent/10 p-6 backdrop-blur-xl [animation-delay:80ms]">
          <div aria-hidden="true" className="absolute -top-16 -right-16 -z-10 size-48 animate-float rounded-full bg-primary/40 blur-3xl" />
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Wallet className="size-4 text-primary" aria-hidden="true" />
            Saldo tersedia
          </span>
          <p className="font-display text-4xl font-bold tracking-tight">
            <CountUp value={user.saldo} prefix="Rp" />
          </p>
          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            <span className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
              DANA <span className="font-medium text-foreground">Min. Rp1.000</span>
            </span>
            <span className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
              SeaBank <span className="font-medium text-foreground">Min. Rp10.000</span>
            </span>
          </div>
        </section>
        <Card title="Form penarikan" icon={<Banknote />} className="[animation-delay:160ms]">
          <WithdrawalForm action={tarik} balance={user.saldo} accounts={payoutAccounts} />
        </Card>
      </div>
    </>
  )
}

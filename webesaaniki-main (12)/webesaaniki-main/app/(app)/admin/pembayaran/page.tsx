import { BadgeCheck, Clock, Wallet } from 'lucide-react'
import { Card, PageTitle } from '@/components/ui-kit'
import { requireAdmin } from '@/lib/auth'
import { one } from '@/lib/db'
import { rupiah } from '@/lib/format'

type PaymentTotals = {
  user_count: number
  unwithdrawn_balance: number
  pending_count: number
  pending_amount: number
  approved_count: number
  approved_amount: number
}

const formatCount = (count: number) => count.toLocaleString('id-ID')

export default async function Page() {
  await requireAdmin()

  const totals = await one<PaymentTotals>(`
    SELECT
      (SELECT COUNT(*)::int FROM users WHERE role = 'USER') AS user_count,
      (SELECT COALESCE(SUM(saldo), 0)::double precision FROM users WHERE role = 'USER') AS unwithdrawn_balance,
      (SELECT COUNT(*)::int FROM penarikan WHERE status IN ('Menunggu', 'Diproses')) AS pending_count,
      (SELECT COALESCE(SUM(nominal), 0)::double precision FROM penarikan WHERE status IN ('Menunggu', 'Diproses')) AS pending_amount,
      (SELECT COUNT(*)::int FROM penarikan WHERE status = 'Disetujui') AS approved_count,
      (SELECT COALESCE(SUM(nominal), 0)::double precision FROM penarikan WHERE status = 'Disetujui') AS approved_amount
  `)

  const values = totals ?? {
    user_count: 0,
    unwithdrawn_balance: 0,
    pending_count: 0,
    pending_amount: 0,
    approved_count: 0,
    approved_amount: 0,
  }

  return (
    <>
      <PageTitle sub="Ringkasan saldo user dan status penarikan">Pembayaran Admin</PageTitle>
      <section aria-label="Ringkasan pembayaran" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Saldo user belum ditarik" icon={<Wallet aria-hidden="true" />}>
          <p className="font-display text-3xl font-semibold tracking-tight">{rupiah(values.unwithdrawn_balance)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Saldo tersedia dari {formatCount(values.user_count)} akun user.
          </p>
        </Card>

        <Card title="Penarikan menunggu" icon={<Clock aria-hidden="true" />}>
          <p className="font-display text-3xl font-semibold tracking-tight">{rupiah(values.pending_amount)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {formatCount(values.pending_count)} permintaan berstatus Menunggu atau Diproses.
          </p>
        </Card>

        <Card title="Penarikan disetujui" icon={<BadgeCheck aria-hidden="true" />}>
          <p className="font-display text-3xl font-semibold tracking-tight">{rupiah(values.approved_amount)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {formatCount(values.approved_count)} permintaan sudah disetujui.
          </p>
        </Card>
      </section>
    </>
  )
}

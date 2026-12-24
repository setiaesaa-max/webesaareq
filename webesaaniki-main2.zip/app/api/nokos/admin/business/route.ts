import { NextResponse } from 'next/server'
import { pool } from '@/lib/nokos/db'
import { getSession } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

type SummaryRow = {
  total_orders: number
  eligible_orders: number
  gross_revenue: string
  provider_cost: string
  gross_profit: string
  successful_topups: number
  deposit_fees: string
}

type TopupRow = {
  id: string
  user_id: string
  username: string | null
  amount: string
  credited_amount: string | null
  credited_at: Date | string
}

function numberValue(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

export async function GET() {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  if (!session.user.admin) return NextResponse.json({ error: 'Akses admin diperlukan.' }, { status: 403 })

  try {
    const [summaryResult, topupsResult] = await Promise.all([
      pool.query<SummaryRow>(`
        WITH refund_order_ids AS (
          SELECT order_id
          FROM nokos_transactions
          WHERE type = 'refund' AND order_id IS NOT NULL
          GROUP BY order_id
        ),
        eligible_orders AS (
          SELECT orders.price, orders.cost
          FROM nokos_orders AS orders
          LEFT JOIN refund_order_ids AS refunds ON refunds.order_id = orders.id
          WHERE orders.status <> 'cancelled' AND refunds.order_id IS NULL
        ),
        topup_ledger AS (
          SELECT deposit_id, SUM(amount) AS credited_amount
          FROM nokos_transactions
          WHERE type = 'topup' AND deposit_id IS NOT NULL
          GROUP BY deposit_id
        )
        SELECT
          (SELECT COUNT(*)::int FROM nokos_orders) AS total_orders,
          (SELECT COUNT(*)::int FROM eligible_orders) AS eligible_orders,
          (SELECT COALESCE(SUM(price), 0)::text FROM eligible_orders) AS gross_revenue,
          (SELECT COALESCE(SUM(cost), 0)::text FROM eligible_orders) AS provider_cost,
          (SELECT COALESCE(SUM(price - cost), 0)::text FROM eligible_orders) AS gross_profit,
          (SELECT COUNT(*)::int FROM nokos_deposits WHERE status = 'paid' AND credited_at IS NOT NULL) AS successful_topups,
          (
            SELECT COALESCE(SUM(GREATEST(deposits.amount - COALESCE(ledger.credited_amount, deposits.amount), 0)), 0)::text
            FROM nokos_deposits AS deposits
            LEFT JOIN topup_ledger AS ledger ON ledger.deposit_id = deposits.id
            WHERE deposits.status = 'paid' AND deposits.credited_at IS NOT NULL
          ) AS deposit_fees
      `),
      pool.query<TopupRow>(`
        WITH topup_ledger AS (
          SELECT deposit_id, SUM(amount) AS credited_amount
          FROM nokos_transactions
          WHERE type = 'topup' AND deposit_id IS NOT NULL
          GROUP BY deposit_id
        )
        SELECT
          deposits.id,
          deposits.user_id,
          users.username,
          deposits.amount::text AS amount,
          ledger.credited_amount::text AS credited_amount,
          deposits.credited_at
        FROM nokos_deposits AS deposits
        LEFT JOIN topup_ledger AS ledger ON ledger.deposit_id = deposits.id
        LEFT JOIN users ON users.id::text = deposits.user_id
        WHERE deposits.status = 'paid' AND deposits.credited_at IS NOT NULL
        ORDER BY deposits.credited_at DESC
        LIMIT $1
      `, [30]),
    ])

    const summary = summaryResult.rows[0]
    const grossProfit = numberValue(summary?.gross_profit)
    const depositFees = numberValue(summary?.deposit_fees)

    return NextResponse.json({
      totalOrders: numberValue(summary?.total_orders),
      eligibleOrders: numberValue(summary?.eligible_orders),
      grossRevenue: numberValue(summary?.gross_revenue),
      providerCost: numberValue(summary?.provider_cost),
      grossProfit,
      depositFees,
      netProfit: grossProfit - depositFees,
      successfulTopups: numberValue(summary?.successful_topups),
      recentTopups: topupsResult.rows.map((topup) => ({
        id: topup.id,
        username: topup.username?.trim() || `Akun #${topup.user_id}`,
        amount: numberValue(topup.amount),
        creditedAmount: numberValue(topup.credited_amount),
        creditedAt: topup.credited_at,
      })),
    })
  } catch {
    return NextResponse.json({ error: 'Ringkasan bisnis belum dapat dimuat. Coba lagi sebentar.' }, { status: 503 })
  }
}

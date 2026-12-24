import { Leaderboard } from '@/components/leaderboard'
import { PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { ensureReferralSchema, getLeaderboardSettings, getPreviousWeekLeaderboard, query } from '@/lib/db'

type ScoreRow = { user_id: number; username: string; approved: number; amount: number }

const ORDER = 'ORDER BY approved DESC, amount DESC, u.username ASC, u.id ASC LIMIT 100'
const SUM = 'COALESCE(SUM(CASE WHEN s.credited_amount > 0 THEN s.credited_amount ELSE s.nominal END),0)::int AS amount'

export default async function Page() {
  const user = await requireUser()
  await ensureReferralSchema()
  const [leaderboardSettings, weeklyRows, todayRows, allRows, previousWeekLeaderboard] = await Promise.all([
    getLeaderboardSettings(),
    query<ScoreRow>(`WITH local_day AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date AS today, ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date - ((EXTRACT(DOW FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta'))::int + 6) % 7))::date AS monday) SELECT u.id AS user_id, u.username, COUNT(*)::int AS approved, ${SUM} FROM setoran s JOIN users u ON u.id = s.user_id CROSS JOIN local_day WHERE s.status = 'Disetujui' AND u.role <> 'ADMIN' AND (s.processed_at AT TIME ZONE 'Asia/Jakarta')::date >= local_day.monday AND (s.processed_at AT TIME ZONE 'Asia/Jakarta')::date <= local_day.today GROUP BY u.id, u.username ${ORDER}`),
    query<ScoreRow>(`WITH local_day AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date AS today) SELECT u.id AS user_id, u.username, COUNT(*)::int AS approved, ${SUM} FROM setoran s JOIN users u ON u.id = s.user_id CROSS JOIN local_day WHERE s.status = 'Disetujui' AND u.role <> 'ADMIN' AND (s.processed_at AT TIME ZONE 'Asia/Jakarta')::date = local_day.today GROUP BY u.id, u.username ${ORDER}`),
    query<ScoreRow>(`SELECT u.id AS user_id, u.username, COUNT(*)::int AS approved, ${SUM} FROM setoran s JOIN users u ON u.id = s.user_id WHERE s.status = 'Disetujui' AND u.role <> 'ADMIN' GROUP BY u.id, u.username ${ORDER}`),
    getPreviousWeekLeaderboard(user.id),
  ])

  const claimRow = previousWeekLeaderboard.rows.find((row) => row.user_id === user.id)
  const claimThreshold = claimRow ? leaderboardSettings.thresholds[claimRow.rank - 1] : 0
  const claimReward = claimRow ? leaderboardSettings.rewards[claimRow.rank - 1] : 0
  const claimable = Boolean(claimRow && !previousWeekLeaderboard.alreadyClaimed && claimReward > 0 && claimThreshold > 0 && claimRow.approved >= claimThreshold)

  // Foto dimuat lazy oleh browser dan di-cache oleh route avatar; yang belum punya foto tampil inisial.
  const withAvatar = (rows: ScoreRow[]) => rows.map((row) => ({ ...row, avatarUrl: `/api/profile/avatar?userId=${row.user_id}` }))

  return (
    <>
      <PageTitle sub="Peringkat semua penyetor Gmail">Leaderboard</PageTitle>
      <Leaderboard
        weekly={withAvatar(weeklyRows)}
        today={withAvatar(todayRows)}
        all={withAvatar(allRows)}
        rewards={leaderboardSettings.rewards}
        thresholds={leaderboardSettings.thresholds}
        claimable={claimable}
        alreadyClaimed={previousWeekLeaderboard.alreadyClaimed}
      />
    </>
  )
}

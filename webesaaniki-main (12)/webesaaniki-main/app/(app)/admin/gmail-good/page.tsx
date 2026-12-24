import { CopyGmailButton } from '@/components/copy-button'
import { RoomManager } from '@/components/room-manager'
import { PageTitle } from '@/components/ui-kit'
import { requireAdmin } from '@/lib/auth'
import { ensureSetoranSchema, query } from '@/lib/db'

export default async function Page() {
  await requireAdmin()
  await ensureSetoranSchema()
  const rows = await query<{ id: number; gmail: string; room: string; sandi: string; rate: number; status: string; created_at: string }>("SELECT id, gmail, room, sandi, rate, status, created_at FROM setoran WHERE COALESCE(room, 'good') = 'good' ORDER BY id DESC")
  return <div className="flex flex-col gap-6"><PageTitle sub={`${rows.length} Gmail Good`} action={<CopyGmailButton rows={rows.map((row) => ({ gmail: row.gmail, createdAt: row.created_at, status: row.status, room: row.room }))} />}>Gmail Good</PageTitle><RoomManager rows={rows} room="good" passwords={[...new Set(rows.map((row) => row.sandi?.trim()).filter(Boolean))]} /></div>
}

import { CaptchaAddForm, RoomManager } from '@/components/room-manager'
import { CopyGmailButton } from '@/components/copy-button'
import { Card, PageTitle } from '@/components/ui-kit'
import { requireAdmin } from '@/lib/auth'
import { ensureSetoranSchema, getSandiList, query } from '@/lib/db'

export default async function Page() {
  await requireAdmin()
  await ensureSetoranSchema()
  const passwords = await getSandiList('captcha')
  const rows = await query<{ id: number; gmail: string; room: string; sandi: string; rate: number; status: string; created_at: string }>("SELECT id, gmail, room, sandi, rate, status, created_at FROM setoran WHERE room = 'captcha' ORDER BY id DESC")
  return <div className="flex flex-col gap-6"><PageTitle sub={`${rows.length} Gmail Captcha`} action={<CopyGmailButton rows={rows.map((row) => ({ gmail: row.gmail, createdAt: row.created_at, status: row.status, room: row.room, sandi: row.sandi }))} />}>Gmail Captcha</PageTitle><Card title="Tambah Gmail Captcha"><CaptchaAddForm /></Card><RoomManager rows={rows} room="captcha" passwords={passwords} /></div>
}

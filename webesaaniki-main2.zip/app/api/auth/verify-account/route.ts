import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { ensureReferralSchema, exec, one } from '@/lib/db'

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { email, code } = await request.json()
  const normalized = String(email ?? '').trim().toLowerCase()
  await ensureReferralSchema()
  const verified = await one<{ email: string }>('SELECT email FROM email_verifications WHERE email = $1 AND code = $2 AND expires_at > now()', [normalized, String(code ?? '')])
  if (!verified) return NextResponse.json({ error: 'Kode salah atau kedaluwarsa' }, { status: 400 })
  const duplicate = await one<{ id: number }>('SELECT id FROM users WHERE lower(email) = $1 AND id <> $2', [normalized, user.id])
  if (duplicate) return NextResponse.json({ error: 'Gmail sudah digunakan akun lain' }, { status: 409 })
  await exec('UPDATE users SET email = $1 WHERE id = $2', [normalized, user.id])
  return NextResponse.json({ ok: true })
}

import { Resend } from 'resend'
import { randomInt } from 'node:crypto'
import { ensureReferralSchema, exec, one } from '@/lib/db'

const GMAIL = /^[a-z0-9.+_-]+@gmail\.com$/i

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  if (!GMAIL.test(email)) return Response.json({ error: 'Masukkan alamat Gmail yang valid' }, { status: 400 })

  await ensureReferralSchema()
  const existing = await one<{ id: number }>('SELECT id FROM users WHERE lower(email) = $1', [email])
  if (existing) return Response.json({ error: 'Gmail sudah terdaftar' }, { status: 409 })

  if (!process.env.RESEND_API_KEY) {
    return Response.json({ error: 'Verifikasi Gmail belum aktif. Kosongkan Gmail untuk daftar tanpa verifikasi.' }, { status: 503 })
  }

  const code = String(randomInt(100000, 1000000))
  const resend = new Resend(process.env.RESEND_API_KEY)
  const configuredDomain = process.env.RESEND_EMAIL_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  const from = configuredDomain
    ? `EsaaSetia <noreply@${configuredDomain}>`
    : 'EsaaSetia <onboarding@resend.dev>'
  const { error } = await resend.emails.send({
    from,
    to: [email],
    subject: 'Kode verifikasi EsaaSetia',
    html: `<p>Kode verifikasi kamu adalah <strong>${code}</strong>.</p><p>Kode berlaku selama 10 menit. Jangan bagikan kode ini.</p>`,
  }, { idempotencyKey: `signup-verification/${email}/${code}` })
  if (error) {
    console.error('[v0] Resend verification email failed:', error)
    const message = error.message.toLowerCase().includes('domain')
      ? 'Domain pengirim email belum terverifikasi di Resend'
      : error.message.toLowerCase().includes('api key')
        ? 'Konfigurasi API Resend tidak valid'
        : 'Resend gagal mengirim email verifikasi'
    return Response.json({ error: message }, { status: 502 })
  }

  await exec("DELETE FROM email_verifications WHERE email = $1", [email])
  await exec("INSERT INTO email_verifications(email, code, expires_at) VALUES($1, $2, now() + interval '10 minutes')", [email, code])
  return Response.json({ ok: true })
}

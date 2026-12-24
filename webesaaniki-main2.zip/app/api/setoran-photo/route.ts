import { query } from '@/lib/db'

export async function GET() {
  const rows = await query<{ key: string; value: string }>(
    'SELECT key, value FROM app_content WHERE key = ANY($1)',
    [['setoran_photo_data', 'setoran_photo_type']],
  )
  const data = rows.find((r) => r.key === 'setoran_photo_data')?.value
  const type = rows.find((r) => r.key === 'setoran_photo_type')?.value ?? 'image/jpeg'
  if (!data) return new Response('Not found', { status: 404 })

  return new Response(Buffer.from(data, 'base64'), {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

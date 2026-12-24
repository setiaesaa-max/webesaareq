import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { isSameOrigin } from '@/lib/tutorial-video'

// Upload langsung dari browser ke Blob (menghindari batas body 4.5MB serverless).
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody

  // Callback "upload-completed" datang dari server Vercel (tanpa cookie), sudah diverifikasi oleh handleUpload.
  if (body.type === 'blob.generate-client-token') {
    const user = await getUser()
    if (user?.role !== 'ADMIN' || !isSameOrigin(request)) {
      return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 403 })
    }
  }

  try {
    const json = await handleUpload({
      body,
      request,
      token: process.env.VIDEO_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
        maximumSizeInBytes: 200 * 1024 * 1024, // 200 MB
        addRandomSuffix: true,
      }),
      onUploadCompleted: async () => {},
    })
    return NextResponse.json(json)
  } catch (error) {
    console.error('[tutorial-video] upload token failed:', error)
    return NextResponse.json({ error: 'Upload gagal disiapkan.' }, { status: 400 })
  }
}

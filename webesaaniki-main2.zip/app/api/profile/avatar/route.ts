import { get, put } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import { getUser } from '@/lib/auth'
import { avatarPathFor, getUserProfile, profileBlobToken, saveUserProfile, verifyAvatarUploadToken } from '@/lib/profile-storage'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const imageTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

function hasValidImageSignature(type: string, bytes: Uint8Array) {
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (type === 'image/png') return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)
  return type === 'image/webp' && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })

  if (!verifyAvatarUploadToken(request.headers.get('x-avatar-upload-token'), user.id)) {
    return NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 403 })
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES + 8192) {
    return NextResponse.json({ error: 'Ukuran foto maksimal 5 MB.' }, { status: 413 })
  }

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!(file instanceof File)) return NextResponse.json({ error: 'Pilih foto profil terlebih dahulu.' }, { status: 400 })
    if (file.size < 1 || file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: 'Ukuran foto maksimal 5 MB.' }, { status: 413 })

    const contentType = file.type as keyof typeof imageTypes
    if (!Object.hasOwn(imageTypes, contentType)) {
      return NextResponse.json({ error: 'Gunakan file JPG, PNG, atau WebP.' }, { status: 415 })
    }

    const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    if (!hasValidImageSignature(contentType, signature)) {
      return NextResponse.json({ error: 'File bukan gambar yang valid.' }, { status: 415 })
    }

    const profile = await getUserProfile(user.id)
    const avatarPath = avatarPathFor(user.id)
    await put(avatarPath, file, {
      access: 'private',
      token: profileBlobToken,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      cacheControlMaxAge: 60,
    })
    await saveUserProfile(user.id, { ...profile, avatarPath })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[v0] Profile avatar upload failed:', error)
    return NextResponse.json({ error: 'Foto profil gagal disimpan. Coba lagi.' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 })

  const userId = Number(request.nextUrl.searchParams.get('userId'))
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return NextResponse.json({ error: 'Profil tidak valid.' }, { status: 400 })
  }

  try {
    const profile = await getUserProfile(userId)
    if (!profile.avatarPath) return new NextResponse('Foto profil tidak ditemukan.', { status: 404, headers: { 'Cache-Control': 'private, max-age=300' } })

    const result = await get(profile.avatarPath, {
      access: 'private',
      token: profileBlobToken,
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return new NextResponse('Foto profil tidak ditemukan.', { status: 404, headers: { 'Cache-Control': 'private, max-age=300' } })

    const headers = {
      ETag: result.blob.etag,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    }
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })

    return new NextResponse(result.stream, {
      headers: { ...headers, 'Content-Type': result.blob.contentType },
    })
  } catch (error) {
    console.error('[v0] Profile avatar delivery failed:', error)
    return NextResponse.json({ error: 'Foto profil gagal dimuat.' }, { status: 500 })
  }
}

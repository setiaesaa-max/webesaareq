import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { get, put } from '@vercel/blob'

export type PayoutAccount = { name: string; number: string }
export type PayoutAccounts = { DANA: PayoutAccount | null; SeaBank: PayoutAccount | null }
export type UserProfile = { avatarPath: string | null; payoutAccounts: PayoutAccounts }

const privateToken = process.env.PROFILE_BLOB_READ_WRITE_TOKEN
export const profileBlobToken = privateToken
const profilePath = (userId: number) => `user-profiles/${userId}/profile.json`
export function avatarPathFor(userId: number) {
  return `user-profiles/${userId}/avatar`
}
function avatarUploadSignature(userId: number) {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error('BETTER_AUTH_SECRET is not configured')
  return createHmac('sha256', secret).update(`profile-avatar-upload:${userId}`).digest()
}

export function createAvatarUploadToken(userId: number) {
  return avatarUploadSignature(userId).toString('hex')
}

export function verifyAvatarUploadToken(token: string | null, userId: number) {
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return false
  const expected = avatarUploadSignature(userId)
  const provided = Buffer.from(token, 'hex')
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

function emptyProfile(): UserProfile {
  return { avatarPath: null, payoutAccounts: { DANA: null, SeaBank: null } }
}

function normalizeAccount(value: unknown): PayoutAccount | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const name = typeof v.name === 'string' ? v.name.trim() : ''
  const number = typeof v.number === 'string' ? v.number.trim() : ''
  if (!name && !number) return null
  return { name, number }
}

function normalizeProfile(userId: number, value: unknown): UserProfile {
  const base = emptyProfile()
  if (!value || typeof value !== 'object') return base
  const v = value as Record<string, unknown>
  const avatarPath = typeof v.avatarPath === 'string' ? v.avatarPath : null
  const payout = v.payoutAccounts as Record<string, unknown> | undefined
  return {
    avatarPath,
    payoutAccounts: {
      DANA: normalizeAccount(payout?.DANA),
      SeaBank: normalizeAccount(payout?.SeaBank),
    },
  }
}

export async function getUserProfile(userId: number): Promise<UserProfile> {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Invalid user id')
  if (!privateToken) throw new Error('PROFILE_BLOB_READ_WRITE_TOKEN is not configured')
  const blob = await get(profilePath(userId), { access: 'private', token: privateToken })
  if (!blob) return emptyProfile()
  const content = await new Response(blob.stream).text()
  return normalizeProfile(userId, JSON.parse(content))
}

// Khusus untuk tampilan (read-only): bila Blob error, halaman tetap terbuka dengan profil kosong.
// Jangan dipakai sebelum saveUserProfile, karena bisa menimpa data dengan profil kosong.
export async function getUserProfileSafe(userId: number): Promise<UserProfile> {
  try {
    return await getUserProfile(userId)
  } catch (error) {
    console.error('getUserProfileSafe gagal:', error)
    return emptyProfile()
  }
}

export async function saveUserProfile(userId: number, profile: UserProfile) {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Invalid user id')
  if (!privateToken) throw new Error('PROFILE_BLOB_READ_WRITE_TOKEN is not configured')
  const normalized = normalizeProfile(userId, profile)
  await put(profilePath(userId), JSON.stringify(normalized), {
    access: 'private',
    token: privateToken,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  })
}

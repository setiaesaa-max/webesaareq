import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { exec, one } from './db'

export type User = { id: number; username: string; role: 'ADMIN' | 'USER'; saldo: number }

const COOKIE = 'sid'
const cookieOpts = { httpOnly: true, secure: true, sameSite: 'none' as const, path: '/' }

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash, extra] = stored.split(':')
  if (!salt || !hash || extra !== undefined || !/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(hash)) {
    return false
  }
  const a = Buffer.from(hash, 'hex')
  const b = scryptSync(password, salt, 64)
  return timingSafeEqual(a, b)
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString('hex')
  const expires = Date.now() + 30 * 864e5
  await exec('DELETE FROM sessions WHERE expires < $1', [Date.now()])
  await exec('INSERT INTO sessions(token, user_id, expires) VALUES($1,$2,$3)', [token, userId, expires])
  ;(await cookies()).set(COOKIE, token, { ...cookieOpts, expires: new Date(expires) })
}

export async function destroySession() {
  const c = await cookies()
  const token = c.get(COOKIE)?.value
  if (token) await exec('DELETE FROM sessions WHERE token = $1', [token])
  c.set(COOKIE, '', { ...cookieOpts, maxAge: 0 })
}

export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const user = await one<User>(
    'SELECT u.id, u.username, u.role, u.saldo FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires > $2',
    [token, Date.now()],
  )
  return user ?? null
})

export async function requireUser() {
  const user = await getUser()
  if (!user) redirect('/login')
  return user
}

export async function requireAdmin() {
  const user = await requireUser()
  if (user.role !== 'ADMIN') redirect('/dashboard')
  return user
}

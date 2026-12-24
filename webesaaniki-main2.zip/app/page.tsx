import { redirect } from 'next/navigation'
import { Landing } from '@/components/landing/landing'
import { getUser } from '@/lib/auth'
import { getRegisteredUserCount } from '@/lib/db'

export default async function Home() {
  if (await getUser()) redirect('/dashboard')
  const userCount = await getRegisteredUserCount().catch(() => null)
  return <Landing userCount={userCount} />
}

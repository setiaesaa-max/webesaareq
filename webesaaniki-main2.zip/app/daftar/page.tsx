import { AuthPage } from '@/components/auth-form'

export default async function Page({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const params = await searchParams
  const referralCode = typeof params.ref === 'string' ? params.ref.trim().toUpperCase() : ''
  return <AuthPage mode="daftar" referralCode={referralCode || undefined} />
}

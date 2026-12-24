import { BadgeCheck, CircleUserRound, WalletCards } from 'lucide-react'
import { ProfileEditor } from '@/components/profile-editor'
import { ProfileGmailVerification } from '@/components/profile-gmail-verification'
import { Card, PageTitle } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { createAvatarUploadToken, getUserProfileSafe } from '@/lib/profile-storage'
import { one } from '@/lib/db'
import { getPayoutAccounts } from '@/lib/payout-accounts'

export default async function ProfilePage() {
  const user = await requireUser()
  const [profile, payoutAccounts, account] = await Promise.all([
    getUserProfileSafe(user.id),
    getPayoutAccounts(user.id),
    one<{ email: string | null }>('SELECT email FROM users WHERE id = $1', [user.id]),
  ])

  return (
    <>
      <PageTitle sub="Kelola foto, Gmail terverifikasi, dan rekening penarikan">Profil</PageTitle>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Card title="Foto & rekening tersimpan" icon={<CircleUserRound />}>
          <ProfileEditor
            userId={user.id}
            username={user.username}
            accounts={payoutAccounts}
            initialHasAvatar={Boolean(profile.avatarPath)}
            avatarUploadToken={createAvatarUploadToken(user.id)}
          />
        </Card>
        <Card title="Gmail terverifikasi" icon={<BadgeCheck />}>
          <ProfileGmailVerification currentEmail={account?.email ?? null} />
        </Card>
        <div className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/[0.05] p-4 text-sm text-muted-foreground xl:col-span-2">
          <WalletCards className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p>Rekening hanya digunakan untuk memproses penarikan akunmu. Pilih rekening yang sudah disimpan saat mengajukan penarikan.</p>
        </div>
      </div>
    </>
  )
}

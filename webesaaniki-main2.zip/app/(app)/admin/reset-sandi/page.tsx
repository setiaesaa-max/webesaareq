import { ActionForm, SubmitButton } from '@/components/action-form'
import { Card, PageTitle } from '@/components/ui-kit'
import { resetUserPassword } from '@/lib/actions'
import { requireAdmin } from '@/lib/auth'
import { inputCls } from '@/lib/format'
import { KeyRound } from 'lucide-react'

export default async function Page() {
  await requireAdmin()

  return (
    <>
      <PageTitle sub="Atur ulang password akun user berdasarkan username atau email.">Reset Sandi User</PageTitle>

      <div className="max-w-2xl">
        <Card title="Reset Sandi User" icon={<KeyRound />}>
          <p className="mb-5 text-sm leading-relaxed text-muted-foreground">
            Cari akun berdasarkan username atau email. Password baru akan disimpan dalam bentuk hash dan semua sesi aktif user akan diakhiri.
          </p>

          <ActionForm
            action={resetUserPassword}
            clearOnSuccess
            confirmMessage="Password akun user akan diganti dan semua sesi aktifnya dihentikan. Lanjutkan?"
            className="flex flex-col gap-4"
          >
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Username atau email akun</span>
              <input
                name="identifier"
                type="text"
                required
                maxLength={254}
                autoComplete="username"
                placeholder="username atau nama@gmail.com"
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Password baru (min. 6 karakter)</span>
              <input
                name="password"
                type="password"
                required
                minLength={6}
                maxLength={128}
                autoComplete="new-password"
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Konfirmasi password baru</span>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                maxLength={128}
                autoComplete="new-password"
                className={inputCls}
              />
            </label>
            <SubmitButton size="lg" variant="destructive" pendingText="Mereset..." className="sm:self-start">
              <KeyRound data-icon="inline-start" /> Reset Password User
            </SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  )
}

import { ArrowUpRight, Bell, CheckCircle2, Coins, Mail, Send, Upload, Wallet } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { CountUp } from '@/components/count-up'
import { DashboardVideo } from '@/components/dashboard-video'
import { ReferralCopyButton } from '@/components/referral-copy-button'
import { ReferralVerification } from '@/components/referral-verification'
import { ReferralClaim } from '@/components/referral-claim'
import { PushNotificationToggle } from '@/components/push-notification-toggle'
import { RegisteredUsersChip } from '@/components/registered-users-chip'
import { buttonVariants } from '@/components/ui/button'
import { PageTitle, StatusPill, delay } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { ensureReferralSchema, getRate, getRegisteredUserCount, getReferralSettings, isSetoranBuka, one, query } from '@/lib/db'
import { rupiah } from '@/lib/format'
import { getPayoutAccounts } from '@/lib/payout-accounts'
import { getVapidPublicKey } from '@/lib/push'

export default async function Page() {
  const user = await requireUser()
  await ensureReferralSchema()
  const [s, buka, rate, announcements, referral, referralSettings, registeredUsers] = await Promise.all([
    one<{ total: number; ok: number; income: number }>(
      "SELECT COUNT(*)::int AS total, COUNT(CASE WHEN status='Disetujui' THEN 1 END)::int AS ok, COALESCE(SUM(CASE WHEN status='Disetujui' THEN nominal END),0)::int AS income FROM setoran WHERE user_id = $1",
      [user.id],
    ).then((r) => r!),
    isSetoranBuka(),
    getRate(),
    query<{ id: number; title: string; message: string; created_at: string }>('SELECT id, title, message, created_at FROM announcements ORDER BY id DESC LIMIT 5'),
    one<{ referral_code: string | null; email: string | null; invited: number; active: number; claimed: number; rewarded: number }>(
      "SELECT u.referral_code, u.email, u.referral_claimed_invites AS claimed, (SELECT COUNT(*)::int FROM users r WHERE r.referred_by = u.id) AS invited, (SELECT COUNT(*)::int FROM users r WHERE r.referred_by = u.id AND EXISTS (SELECT 1 FROM setoran s WHERE s.user_id = r.id AND s.status = 'Disetujui')) AS active, (SELECT COUNT(*)::int FROM penarikan p WHERE p.user_id = u.id AND p.keterangan = 'Reward Referral' AND p.status <> 'Ditolak') AS rewarded FROM users u WHERE u.id = $1",
      [user.id],
    ).then((r) => r!),
    getReferralSettings(),
    getRegisteredUserCount(),
  ])

  const approval = s.total ? Math.round((s.ok / s.total) * 100) : 0
  const gmailVerified = Boolean(referral.email) && s.ok >= 1
  const referralAvailable = Math.max(referral.invited - referral.claimed, 0)
  const myDana = (await getPayoutAccounts(user.id)).DANA
  const stats = [
    { label: 'Total Gmail', value: s.total, prefix: '', Icon: Mail, tone: 'from-primary/40 to-primary/5 text-primary' },
    { label: 'Gmail Disetujui', value: s.ok, prefix: '', Icon: CheckCircle2, tone: 'from-emerald-400/40 to-emerald-400/5 text-emerald-300' },
    { label: 'Total Pendapatan', value: s.income, prefix: 'Rp', Icon: Coins, tone: 'from-accent/40 to-accent/5 text-accent' },
  ]

  return (
    <>
      <PageTitle
        sub={`Halo, ${user.username} — senang melihatmu lagi`}
        action={
          <div role="group" aria-label="Status setoran dan notifikasi" className="flex items-center gap-2">
            <StatusPill open={buka} />
            <PushNotificationToggle publicKey={getVapidPublicKey()} />
          </div>
        }
      >
        Dashboard
      </PageTitle>

      <section className="glass flex animate-fade-up items-center gap-4 rounded-2xl p-4 [animation-delay:40ms] md:p-5" aria-label="Profil website">
        <div className="relative size-12 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/10">
          <Image src="/esaa-setia-blue.jpg" alt="Logo EsaaSetia" fill sizes="48px" className="object-cover" />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-semibold tracking-tight">Setoran Gmail EsaaSetia</h2>
          <p className="text-xs text-muted-foreground md:text-sm">
            Setor Gmail dengan mudah, cepat, dan terpercaya. Saldo langsung masuk setelah disetujui.
          </p>
        </div>
      </section>

      <DashboardVideo />

      <section
        aria-label="Saldo"
        className="gradient-border relative isolate animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-br from-primary/25 via-background/40 to-accent/10 p-6 shadow-[0_30px_80px_-30px_var(--glow)] backdrop-blur-xl [animation-delay:80ms] md:p-8"
      >
        <div aria-hidden="true" className="absolute -top-20 -right-10 -z-10 size-72 animate-float rounded-full bg-primary/40 blur-3xl" />
        <div aria-hidden="true" className="bg-grid absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
        <RegisteredUsersChip count={registeredUsers} className="absolute top-6 right-6 md:top-8 md:right-8" />

        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-3">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="flex size-7 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
                <Wallet className="size-3.5 text-foreground" aria-hidden="true" />
              </span>
              Saldo tersedia
            </span>
            <p className="font-display text-4xl font-bold tracking-tight md:text-6xl">
              <CountUp value={user.saldo} prefix="Rp" />
            </p>
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              Rate {rupiah(rate)} per Gmail disetujui
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <a
              href="https://t.me/esaasetiajimel"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ size: 'lg', variant: 'outline' })}
            >
              <Send data-icon="inline-start" />
              Join Komunitas
            </a>
            {buka && (
              <Link href="/setoran" className={buttonVariants({ size: 'lg', className: 'group' })}>
                <Upload data-icon="inline-start" />
                Setor Gmail
              </Link>
            )}
            <Link href="/penarikan" className={buttonVariants({ size: 'lg', variant: 'secondary', className: 'group' })}>
              Tarik Saldo
              <ArrowUpRight
                data-icon="inline-end"
                className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {stats.map(({ label, value, prefix, Icon, tone }, i) => (
          <div
            key={label}
            style={delay(i + 2)}
            className={`glass group relative flex animate-fade-up flex-col gap-4 overflow-hidden rounded-2xl p-5 transition-all duration-500 hover:-translate-y-1 hover:border-white/20 ${i === 2 ? 'col-span-2 lg:col-span-1' : ''}`}
          >
            <div
              aria-hidden="true"
              className={`absolute -right-8 -bottom-8 size-28 rounded-full bg-gradient-to-br opacity-40 blur-2xl transition-all duration-700 group-hover:scale-150 group-hover:opacity-80 ${tone}`}
            />
            <div className="relative flex items-center justify-between">
              <span className="text-xs tracking-wide text-muted-foreground uppercase">{label}</span>
              <span className={`flex size-9 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-white/10 transition-transform duration-500 group-hover:rotate-12 ${tone}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
            </div>
            <p className="relative font-display text-2xl font-bold md:text-3xl">
              <CountUp value={value} prefix={prefix} />
            </p>
            {i === 1 && (
              <div className="relative flex flex-col gap-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-accent transition-[width] duration-1000"
                    style={{ width: `${approval}%` }}
                  />
                </div>
                <span className="text-xs text-muted-foreground">{approval}% tingkat persetujuan</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {announcements.length > 0 && (
        <section aria-labelledby="announcements-heading" style={delay(5)} className="glass flex animate-fade-up flex-col gap-4 rounded-2xl p-5 md:p-6">
          <div className="flex items-center gap-3">
            <span className="relative flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/40 to-orange-500/10 text-amber-300 ring-1 ring-white/10">
              <Bell className="size-4 origin-top animate-[wiggle_2.5s_ease-in-out_infinite]" aria-hidden="true" />
              <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-rose-400 ring-2 ring-background" />
            </span>
            <h2 id="announcements-heading" className="text-lg font-semibold">
              Pengumuman Penting
            </h2>
          </div>
          <div className="flex flex-col gap-3">
            {announcements.map((item, i) => (
              <article
                key={item.id}
                style={delay(i + 6)}
                className="group relative animate-fade-up overflow-hidden rounded-xl border border-white/8 bg-white/[0.03] p-4 pl-5 transition-all duration-300 hover:border-primary/30 hover:bg-primary/[0.05]"
              >
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-primary to-accent opacity-60 transition-opacity group-hover:opacity-100" />
                <h3 className="font-medium">{item.title}</h3>
                <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{item.message}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="glass flex flex-col gap-3 rounded-2xl p-5" aria-label="Program referral">
        <ReferralVerification verified={Boolean(referral.email)} />
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Undang teman</h2>
            <p className="text-sm text-muted-foreground">{gmailVerified ? `Bagikan kode ini. Dapatkan ${rupiah(referralSettings.reward)} setelah berhasil mengundang ${referralSettings.threshold} orang${referralSettings.minActive > 0 ? ` dan minimal ${referralSettings.minActive} di antaranya sudah punya setoran disetujui` : ''}.` : referral.email ? 'Gmail sudah terverifikasi. Kode referral muncul setelah minimal 1 Gmail kamu disetujui.' : 'Kode referral muncul setelah Gmail terverifikasi lewat Resend dan minimal 1 Gmail kamu disetujui.'}</p>
          </div>
          <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{referral.rewarded} reward</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <code className="font-display text-lg font-bold tracking-widest">{gmailVerified ? (referral.referral_code ?? 'Menyiapkan...') : 'TERKUNCI'}</code>
              {gmailVerified && referral.referral_code && <ReferralCopyButton code={referral.referral_code} />}
            </div>
            {gmailVerified && referral.referral_code && (
              <a
                href={`/daftar?ref=${encodeURIComponent(referral.referral_code)}`}
                className="max-w-full truncate text-xs text-primary underline decoration-primary/40 underline-offset-2 hover:text-foreground"
              >
                Link https://www.esaasetiaweb.com/daftar?ref={referral.referral_code}
              </a>
            )}
          </div>
          <span className="text-xs text-muted-foreground">{referral.invited} orang diundang</span>
        </div>
        {gmailVerified && <ReferralClaim available={referralAvailable} target={referralSettings.threshold} active={referral.active} minActive={referralSettings.minActive} reward={referralSettings.reward} claimed={referral.rewarded > 0} dana={myDana} />}
      </section>

      </>
  )
}

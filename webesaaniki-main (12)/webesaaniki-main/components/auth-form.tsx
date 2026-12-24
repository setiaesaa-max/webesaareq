import { ArrowRight, BadgeCheck, User, Wallet, Zap } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { AuroraBackground } from '@/components/aurora-background'
import { authAction } from '@/lib/actions'
import { getUser } from '@/lib/auth'
import { inputCls } from '@/lib/format'
import { PasswordField } from '@/components/password-field'
import { DeviceIdField } from '@/components/device-id-field'
import { SignupReferralFields } from '@/components/signup-referral-fields'

const features = [
  { icon: Zap, title: 'Setor super cepat', text: 'Kirim ratusan Gmail sekaligus, 1 baris 1 akun.' },
  { icon: BadgeCheck, title: 'Verifikasi transparan', text: 'Pantau status tiap Gmail secara real-time.' },
  { icon: Wallet, title: 'Tarik saldo kapan saja', text: 'Cair ke DANA atau SeaBank tanpa ribet.' },
]

const marquee = ['Gmail Good', 'Gmail Captcha', 'Saldo Instan', 'DANA', 'SeaBank', 'Terpercaya', 'Real-time']

export async function AuthPage({ mode, referralCode }: { mode: 'login' | 'daftar'; referralCode?: string }) {
  if (await getUser()) redirect('/dashboard')
  const isLogin = mode === 'login'

  return (
    <main className="relative isolate grid min-h-dvh overflow-hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <AuroraBackground />

      <section className="relative hidden min-w-0 flex-col justify-between gap-10 p-12 lg:flex">
        <Link href="/" className="flex animate-fade-up items-center gap-3">
          <span className="relative flex size-11 items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-spin-slow rounded-xl bg-[conic-gradient(from_0deg,var(--primary),var(--accent),var(--primary))] blur-[2px]"
            />
            <span className="relative size-10 overflow-hidden rounded-[0.65rem] bg-background">
              <Image src="/esaa-setia-blue.jpg" alt="" width={40} height={40} className="size-full object-cover" />
            </span>
          </span>
          <span className="font-display text-xl font-bold tracking-tight">
            Esaa<span className="text-gradient animate-gradient">Setia</span>
          </span>
        </Link>

        <div className="flex flex-col gap-8">
          <span className="inline-flex w-fit animate-fade-up items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted-foreground backdrop-blur [animation-delay:100ms]">
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative size-2 rounded-full bg-emerald-400" />
            </span>
            Platform setoran Gmail #1
          </span>
          <h1 className="max-w-xl animate-fade-up text-5xl leading-[1.05] font-bold tracking-tight text-balance [animation-delay:180ms] xl:text-6xl">
            Ubah Gmail kamu jadi <span className="text-gradient animate-gradient">penghasilan</span> nyata.
          </h1>
          <ul className="flex max-w-md flex-col gap-3">
            {features.map(({ icon: Icon, title, text }, i) => (
              <li
                key={title}
                style={{ animationDelay: `${300 + i * 120}ms` }}
                className="glass group flex animate-fade-up items-start gap-4 rounded-2xl p-4 transition-all duration-500 hover:translate-x-2 hover:border-primary/40"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/40 to-accent/20 text-foreground ring-1 ring-white/10 transition-transform duration-500 group-hover:rotate-12">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">{title}</span>
                  <span className="text-sm text-muted-foreground">{text}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative -mx-12 overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_15%,black_85%,transparent)]">
          <div className="flex w-max animate-marquee gap-8 font-display text-sm tracking-[0.2em] text-muted-foreground/50 uppercase">
            {[...marquee, ...marquee].map((word, i) => (
              <span key={i} className="flex items-center gap-8">
                {word}
                <span className="size-1 rounded-full bg-primary/60" aria-hidden="true" />
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="gradient-border glass relative w-full max-w-md animate-fade-up rounded-3xl p-7 shadow-[0_30px_80px_-20px_var(--glow)] [animation-delay:200ms] sm:p-9">
          <div className="flex flex-col gap-7">
            <div className="flex flex-col gap-4">
              <span className="relative flex size-14 items-center justify-center lg:hidden">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 animate-spin-slow rounded-2xl bg-[conic-gradient(from_0deg,var(--primary),var(--accent),var(--primary))] blur-[2px]"
                />
                <span className="relative size-[3.3rem] overflow-hidden rounded-[0.9rem] bg-background">
                  <Image src="/esaa-setia-blue.jpg" alt="Logo EsaaSetia" width={56} height={56} className="size-full object-cover" />
                </span>
              </span>
              <div className="flex flex-col gap-1.5">
                <h2 className="text-3xl font-bold tracking-tight">
                  {isLogin ? 'Selamat datang ' : 'Buat akun '}
                  <span className="text-gradient animate-gradient">{isLogin ? 'kembali' : 'baru'}</span>
                </h2>
                <p className="text-sm text-muted-foreground">
                  {isLogin ? 'Masuk untuk melanjutkan ke Setoran Gmail EsaaSetia' : 'Daftar gratis dan mulai setor Gmail hari ini'}
                </p>
              </div>
            </div>

            <ActionForm action={authAction} className="flex flex-col gap-4">
              <input type="hidden" name="mode" value={mode} />
              {!isLogin && <DeviceIdField />}
              {!isLogin && <SignupReferralFields lockedCode={referralCode} />}
              <label className="flex flex-col gap-2 text-sm font-medium">
                {isLogin ? 'Username atau Gmail terverifikasi' : 'Username'}
                <span className="group relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary"
                    aria-hidden="true"
                  />
                  <input name="username" required autoComplete="username" placeholder={isLogin ? 'username atau Gmail' : 'username kamu'} className={`${inputCls} pl-10`} />
                </span>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium">
                Password
                <PasswordField
                  name="password"
                  minLength={6}
                  placeholder="minimal 6 karakter"
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                />
              </label>
              <SubmitButton size="lg" pendingText="Memproses..." className="group mt-2 w-full">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/30 to-transparent"
                />
                <span className="relative">{isLogin ? 'Masuk Sekarang' : 'Daftar Sekarang'}</span>
                <ArrowRight className="relative transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </SubmitButton>
            </ActionForm>

            <div className="flex items-center gap-3 text-xs text-muted-foreground/70">
              <span className="h-px flex-1 bg-white/10" />
              atau
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <p className="text-center text-sm text-muted-foreground">
              {isLogin ? 'Belum punya akun? ' : 'Sudah punya akun? '}
              <Link
                href={isLogin ? '/daftar' : '/login'}
                className="font-semibold text-foreground underline decoration-primary decoration-2 underline-offset-4 transition-colors hover:text-primary"
              >
                {isLogin ? 'Daftar gratis' : 'Masuk'}
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}

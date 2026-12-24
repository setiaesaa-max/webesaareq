import { ArrowRight, BadgeCheck, Coins, Crown, Gift, ListChecks, Send, ShieldCheck, Smartphone, Sparkles, Trophy, UserPlus, Wallet, Zap } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { AuroraBackground } from '@/components/aurora-background'
import { Particles } from './particles'
import { Reveal } from './reveal'
import { Stat } from './stat'
import { TiltCard } from './tilt-card'

const features = [
  { icon: Zap, title: 'Setor Super Cepat', text: 'Kirim ratusan Gmail sekaligus, satu baris satu akun. Tanpa ribet, tanpa antre.' },
  { icon: BadgeCheck, title: 'Gmail Good & Captcha', text: 'Dua jalur setoran untuk berbagai jenis akun, dengan status yang jelas di setiap tahap.' },
  { icon: ListChecks, title: 'Pantau Real-time', text: 'Riwayat dan status setoran terbarui langsung. Kamu selalu tahu posisi tiap akun.' },
  { icon: Wallet, title: 'Tarik ke DANA & SeaBank', text: 'Saldo cair ke e-wallet dan bank digital favoritmu, kapan pun kamu siap.' },
  { icon: Gift, title: 'Bonus Referral', text: 'Ajak teman bergabung dan dapatkan hadiah setelah mereka mencapai target setoran.' },
  { icon: Trophy, title: 'Leaderboard Eksklusif', text: 'Naik peringkat bersama penyetor terbaik dan tunjukkan konsistensimu.' },
]

const steps = [
  { n: '01', icon: UserPlus, title: 'Daftar Gratis', text: 'Buat akun dalam hitungan detik.' },
  { n: '02', icon: Send, title: 'Setor Gmail', text: 'Tempel daftar akun, lalu kirim.' },
  { n: '03', icon: BadgeCheck, title: 'Disetujui', text: 'Pantau verifikasi secara real-time.' },
  { n: '04', icon: Wallet, title: 'Tarik Saldo', text: 'Cairkan ke DANA atau SeaBank.' },
]

const trust = ['Gmail Good', 'Gmail Captcha', 'Saldo Cepat', 'DANA', 'SeaBank', 'Real-time', 'Referral', 'Leaderboard']

export function Landing({ userCount = null }: { userCount?: number | null }) {
  return (
    <main className="relative isolate overflow-x-hidden">
      <AuroraBackground />

      {/* NAV */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-background/60 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="relative flex size-9 items-center justify-center">
              <span aria-hidden="true" className="gold-ring absolute inset-0 animate-spin-slow rounded-xl blur-[1.5px]" />
              <span className="relative size-8 overflow-hidden rounded-[0.55rem] bg-background">
                <Image src="/esaa-setia-blue.jpg" alt="Logo EsaaSetia" width={32} height={32} className="size-full object-cover" />
              </span>
            </span>
            <span className="font-display text-lg font-bold tracking-tight">
              Esaa<span className="gold-text">Setia</span>
            </span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              Masuk
            </Link>
            <Link href="/daftar" className="btn-gold rounded-full px-5 py-2 text-sm font-semibold">
              Daftar
            </Link>
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pt-24 lg:pb-28">
        <Particles />
        <div className="relative z-10 flex flex-col gap-7">
          <span className="inline-flex w-fit animate-fade-up items-center gap-2 rounded-full border border-[oklch(0.68_0.21_292/0.3)] bg-[oklch(0.68_0.21_292/0.08)] px-3.5 py-1.5 text-xs font-medium text-[oklch(0.85_0.12_292)] backdrop-blur">
            <Crown className="size-3.5" aria-hidden="true" />
            Platform Setoran Gmail Terpercaya
          </span>
          <h1 className="animate-fade-up text-[2.6rem] leading-[1.04] font-bold tracking-tight text-balance [animation-delay:120ms] sm:text-6xl lg:text-7xl">
            Ubah Gmail jadi <span className="gold-text animate-gradient">penghasilan</span> yang nyata.
          </h1>
          <p className="max-w-xl animate-fade-up text-base leading-relaxed text-muted-foreground [animation-delay:240ms] sm:text-lg">
            EsaaSetia memudahkan kamu menyetor Gmail, memantau verifikasinya secara real-time, dan menarik saldo ke DANA atau SeaBank. Rapi dan aman.
          </p>
          <div className="flex animate-fade-up flex-col gap-3 [animation-delay:360ms] sm:flex-row">
            <Link href="/daftar" className="btn-gold group inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 text-base font-semibold">
              Mulai Gratis
              <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <Link
              href="/login"
              className="glass inline-flex items-center justify-center rounded-full px-7 py-3.5 text-base font-medium transition-all duration-300 hover:border-[oklch(0.68_0.21_292/0.5)]"
            >
              Sudah punya akun? Masuk
            </Link>
          </div>
          <div className="flex animate-fade-up items-center gap-5 text-xs text-muted-foreground [animation-delay:480ms]">
            <span className="flex items-center gap-1.5"><ShieldCheck className="size-4 text-emerald-400" aria-hidden="true" />Aman</span>
            <span className="flex items-center gap-1.5"><Zap className="size-4 text-accent" aria-hidden="true" />Proses cepat</span>
            <span className="flex items-center gap-1.5"><Smartphone className="size-4 text-sky-300" aria-hidden="true" />Ramah HP</span>
          </div>
        </div>

        {/* Hero visual */}
        <div className="relative z-10 mx-auto flex aspect-square w-full max-w-md animate-fade-in items-center justify-center [animation-delay:300ms]">
          <Image src="/landing/hero-orb.svg" alt="" width={600} height={600} priority className="absolute inset-0 size-full animate-spin-slow [animation-duration:60s]" />
          <div className="animate-float-card relative w-[58%]">
            <div aria-hidden="true" className="absolute -inset-6 rounded-[2.5rem] bg-[conic-gradient(from_0deg,oklch(0.68_0.21_292/0.5),oklch(0.68_0.21_292/0.5),oklch(0.82_0.14_195/0.4),oklch(0.68_0.21_292/0.5))] opacity-60 blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/15 shadow-[0_40px_90px_-20px_rgba(0,0,0,0.8)]">
              <Image src="/esaa-setia-blue.jpg" alt="Logo EsaaSetia" width={520} height={520} className="size-full object-cover" />
              <span aria-hidden="true" className="shine absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
            </div>
          </div>

          <div className="glass animate-float-card absolute top-[8%] right-0 flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 shadow-xl [animation-delay:-2s]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300"><BadgeCheck className="size-4" aria-hidden="true" /></span>
            <span className="flex flex-col text-left text-xs leading-tight"><b className="text-sm">Disetujui</b><span className="text-muted-foreground">Gmail terverifikasi</span></span>
          </div>
          <div className="glass animate-float-card absolute bottom-[10%] left-0 flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 shadow-xl [animation-delay:-4s]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-accent/15 text-accent"><Coins className="size-4" aria-hidden="true" /></span>
            <span className="flex flex-col text-left text-xs leading-tight"><b className="text-sm">Saldo masuk</b><span className="text-muted-foreground">Siap ditarik</span></span>
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <div className="relative border-y border-white/5 bg-white/[0.02] py-5 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <div className="flex w-max animate-marquee gap-10 font-display text-sm tracking-[0.25em] text-muted-foreground/60 uppercase">
          {[...trust, ...trust].map((w, i) => (
            <span key={i} className="flex items-center gap-10">
              {w}
              <Sparkles className="size-3 text-[oklch(0.68_0.21_292)]" aria-hidden="true" />
            </span>
          ))}
        </div>
      </div>

      {/* STATS */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <Reveal>
          <div className="glass grid grid-cols-2 gap-8 rounded-3xl p-8 sm:grid-cols-4">
            {userCount !== null && (
              <div className="col-span-2 border-b border-white/10 pb-8 sm:col-span-4">
                <Stat value={userCount} label="User terdaftar" />
              </div>
            )}
            <Stat value={1000} prefix="Rp" label="Min. tarik DANA" />
            <Stat value={10000} prefix="Rp" label="Min. tarik SeaBank" />
            <Stat value={2} label="Jalur setoran" />
            <Stat value={24} suffix="/7" label="Akses kapan saja" />
          </div>
        </Reveal>
      </section>

      {/* FEATURES */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <Reveal className="mx-auto mb-12 flex max-w-2xl flex-col items-center gap-3 text-center">
          <span className="text-xs font-semibold tracking-[0.3em] text-[oklch(0.68_0.21_292)] uppercase">Keunggulan</span>
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">
            Dirancang untuk pengalaman <span className="gold-text">kelas atas</span>
          </h2>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={i * 90}>
              <TiltCard className="glass h-full rounded-3xl p-6 hover:border-[oklch(0.68_0.21_292/0.35)]">
                <div aria-hidden="true" className="relative mb-5 grid h-28 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_30%_20%,oklch(0.68_0.21_292/0.35),transparent_60%),radial-gradient(circle_at_80%_90%,oklch(0.82_0.14_195/0.25),transparent_55%)] bg-[oklch(0.17_0.03_278)]">
                  <span className="bg-grid absolute inset-0 opacity-60" />
                  <span className="absolute top-[22%] left-[18%] size-1.5 animate-ping rounded-full bg-accent" />
                  <span className="absolute right-[16%] bottom-[20%] size-1.5 animate-ping rounded-full bg-primary [animation-delay:-1s]" />
                  <span className="relative flex size-14 animate-float-card items-center justify-center rounded-2xl bg-gradient-to-br from-primary/50 to-accent/30 ring-1 ring-white/15 shadow-[0_10px_30px_-8px_var(--glow)]">
                    <Icon className="size-7" aria-hidden="true" />
                  </span>
                </div>
                <h3 className="mb-2 text-lg font-semibold">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
              </TiltCard>
            </Reveal>
          ))}
        </div>
      </section>

      {/* APP PREVIEW */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:grid-cols-2">
        <Reveal className="flex flex-col gap-6">
          <h2 className="text-3xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">
            Semua status, <span className="gold-text">satu layar</span>
          </h2>
          <ul className="flex flex-col gap-4 text-muted-foreground">
            <li className="flex gap-3"><BadgeCheck className="mt-0.5 size-5 shrink-0 text-emerald-400" aria-hidden="true" /><span><b className="text-foreground">Pantau tiap Gmail.</b> Disetujui, diproses, atau ditolak terlihat jelas.</span></li>
            <li className="flex gap-3"><Coins className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" /><span><b className="text-foreground">Saldo langsung terlihat.</b> Tarik ke DANA mulai Rp1.000 atau SeaBank mulai Rp10.000.</span></li>
            <li className="flex gap-3"><Trophy className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /><span><b className="text-foreground">Naik peringkat.</b> Bandingkan setoranmu di leaderboard.</span></li>
          </ul>
        </Reveal>
        <Reveal delay={150}>
          <div className="mx-auto w-full max-w-[300px] animate-float-card rounded-[2.4rem] border border-white/15 bg-white/5 p-2.5 shadow-[0_40px_90px_-20px_var(--glow)]">
            <div className="flex flex-col gap-3 rounded-[1.9rem] bg-[oklch(0.15_0.03_278)] p-4">
              <div className="flex items-center gap-2.5 font-display text-[15px] font-bold">
                <Image src="/esaa-setia-blue.jpg" alt="" width={30} height={30} className="size-[30px] rounded-[0.55rem]" />
                <span>Esaa<span className="gold-text">Setia</span></span>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-primary via-blue-500 to-accent p-4 text-white">
                <small className="text-xs opacity-85">Saldo kamu</small>
                <b className="block font-display text-2xl">Rp125.000</b>
              </div>
              {[['user1@gmail.com', 'Disetujui', 'text-emerald-400'], ['user2@gmail.com', 'Disetujui', 'text-emerald-400'], ['user3@gmail.com', 'Diproses', 'text-amber-300']].map(([mail, st, c]) => (
                <div key={mail} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[13px]">
                  <span className="min-w-0 truncate">{mail}</span>
                  <span className={c}>{st}</span>
                </div>
              ))}
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full w-0 animate-fill-bar rounded-full bg-gradient-to-r from-primary to-accent" /></div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* STEPS */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <Reveal className="mx-auto mb-14 flex max-w-2xl flex-col items-center gap-3 text-center">
          <span className="text-xs font-semibold tracking-[0.3em] text-[oklch(0.68_0.21_292)] uppercase">Cara Kerja</span>
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">Empat langkah menuju saldo</h2>
        </Reveal>
        <div className="relative grid gap-5 md:grid-cols-4">
          <div aria-hidden="true" className="absolute top-10 right-[12%] left-[12%] hidden h-px bg-gradient-to-r from-transparent via-[oklch(0.68_0.21_292/0.5)] to-transparent md:block" />
          {steps.map((s, i) => (
            <Reveal key={s.n} delay={i * 120}>
              <div className="relative flex flex-col items-center gap-3 text-center">
                <span className="gold-ring relative flex size-[5.5rem] items-center justify-center rounded-full p-[1.5px]">
                  <span className="flex size-full items-center justify-center rounded-full bg-background">
                    <s.icon className="size-8 text-primary" aria-hidden="true" />
                  </span>
                  <b className="absolute -top-1 -right-1 flex size-7 items-center justify-center rounded-full border-2 border-background bg-primary text-xs">{s.n.replace('0', '')}</b>
                </span>
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="text-sm text-muted-foreground">{s.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 pb-24 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] border border-[oklch(0.68_0.21_292/0.3)] bg-gradient-to-br from-[oklch(0.68_0.21_292/0.12)] via-primary/10 to-accent/10 p-10 text-center sm:p-16">
            <div aria-hidden="true" className="absolute -top-24 left-1/2 size-72 -translate-x-1/2 rounded-full bg-[oklch(0.68_0.21_292/0.25)] blur-[90px]" />
            <div className="relative flex flex-col items-center gap-6">
              <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">
                Siap mulai <span className="gold-text animate-gradient">menghasilkan</span>?
              </h2>
              <p className="max-w-lg text-muted-foreground">Daftar gratis hari ini dan rasakan setoran Gmail yang cepat, rapi, dan transparan.</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/daftar" className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-8 py-3.5 font-semibold">
                  Daftar Sekarang <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link href="/login" className="glass inline-flex items-center justify-center rounded-full px-8 py-3.5 font-medium">
                  Masuk
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} EsaaSetia · Setoran Gmail yang aman dan terpercaya
      </footer>
    </main>
  )
}

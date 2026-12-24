'use client'

import {
  ArrowDownToLine,
  CreditCard,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MailCheck,
  MailSearch,
  Megaphone,
  Receipt,
  Search,
  ShieldCheck,
  ShieldHalf,
  Smartphone,
  Sparkles,
  Trophy,
  Upload,
  UserRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Exo_2 } from 'next/font/google'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { logout } from '@/lib/actions'
import { cn } from '@/lib/utils'
import './nav.css'

const exo = Exo_2({ subsets: ['latin'] })

type Item = [href: string, label: string, Icon: LucideIcon]

const userLinks: Item[] = [
  ['/dashboard', 'Dashboard', LayoutDashboard],
  ['/setoran', 'Setoran Gmail Good', Upload],
  ['/setoran-captcha', 'Setor Gmail Captcha', ShieldCheck],
  ['/riwayat-setoran', 'Riwayat Setoran', History],
  ['/leaderboard', 'Leaderboard', Trophy],
  ['/checker', 'Gmail Checker', MailSearch],
  ['/nokos', 'Nokos OTP', Smartphone],
  ['/isi-saldo', 'Isi Saldo', CreditCard],
  ['/penarikan', 'Penarikan', Wallet],
  ['/riwayat-penarikan', 'Riwayat Penarikan', Receipt],
  ['/profil', 'Profil', UserRound],
]
const adminLinks: Item[] = [
  ['/admin', 'Setoran Gmail', ShieldHalf],
  ['/admin/gmail-good', 'Gmail Good', MailCheck],
  ['/admin/gmail-captcha', 'Gmail Captcha', ShieldCheck],
  ['/admin/penarikan', 'Admin Penarikan', ArrowDownToLine],
  ['/admin/pembayaran', 'Pembayaran', CreditCard],
  ['/admin/cari-user', 'Cari User', Search],
  ['/admin/reset-sandi', 'Reset Sandi', KeyRound],
  ['/admin/teks-berjalan', 'Teks Berjalan', Megaphone],
]

function NavLink({ item: [href, label, Icon], active, onClick }: { item: Item; active: boolean; onClick: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex shrink-0 items-center gap-3.5 rounded-xl px-3 py-2.5 text-[17px] font-semibold transition-colors hover:bg-white/10',
        active && 'bg-primary/30 shadow-[inset_0_0_0_1px_oklch(1_0_0/0.15)]',
      )}
    >
      <Icon className={cn('size-6 shrink-0', active ? 'text-primary' : 'text-foreground/85')} aria-hidden="true" />
      {label}
    </Link>
  )
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[19px] fill-none stroke-white">
      <path d="M4 6h16M4 12h11M4 18h16" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

export function Nav({
  userId,
  username,
  isAdmin,
  nokosOpen = true,
  children,
}: {
  userId: number
  username: string
  isAdmin: boolean
  nokosOpen?: boolean
  children?: ReactNode
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  // null = belum dimuat di browser; angka dipakai untuk memuat ulang foto terbaru
  const [avatarVersion, setAvatarVersion] = useState<number | null>(null)
  const [avatarError, setAvatarError] = useState(false)

  useEffect(() => {
    setAvatarVersion(0)
    const onUpdate = () => {
      setAvatarError(false)
      setAvatarVersion(Date.now())
    }
    window.addEventListener('avatar-updated', onUpdate)
    return () => window.removeEventListener('avatar-updated', onUpdate)
  }, [])

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <div className="sticky top-0 z-20 border-b border-white/5 bg-sidebar backdrop-blur-2xl">
        <header className="flex items-center gap-3 p-3 md:px-6">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="menu-samping"
            aria-label="Buka menu"
            className={cn(exo.className, 'kaca group flex size-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl')}
          >
            <MenuIcon />
            <span className="indent-[0.08em] text-[8px] leading-none font-extrabold tracking-[0.08em]">MENU</span>
          </button>

          <Link href="/dashboard" className="flex items-center gap-3">
            <Image src="/esaa-setia-blue.jpg" alt="" width={40} height={40} className="size-10 rounded-xl object-cover" />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-base font-bold tracking-tight">
                Esaa<span className="text-gradient animate-gradient">Setia</span>
              </span>
              <span className="text-[11px] tracking-wider text-muted-foreground uppercase">Setoran Gmail</span>
            </span>
          </Link>
        </header>
        {children}
      </div>

      <div
        aria-hidden="true"
        onClick={close}
        className={cn('fixed inset-0 z-30 bg-black/15 transition-all duration-300', open ? 'visible opacity-100' : 'invisible opacity-0')}
      />

      <aside
        id="menu-samping"
        aria-label="Menu"
        className={cn(
          exo.className,
          'kaca-panel fixed top-2 bottom-2 left-2 z-40 flex w-[min(280px,82%)] flex-col gap-3 rounded-[26px] p-3 transition-all duration-300',
          open ? 'visible translate-x-0' : 'invisible -translate-x-[110%]',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-sm font-bold text-white uppercase">
              {username.slice(0, 2)}
              {avatarVersion !== null && !avatarError && (
                <img
                  src={`/api/profile/avatar?userId=${userId}&v=${avatarVersion}`}
                  alt={`Foto profil ${username}`}
                  className="absolute inset-0 size-full object-cover"
                  onError={() => setAvatarError(true)}
                />
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold">{username}</span>
              <span className="flex items-center gap-1 text-xs">
                <Sparkles className="size-3 text-accent" aria-hidden="true" />
                {isAdmin ? 'Administrator' : 'Member'}
              </span>
            </span>
          </div>
          <button type="button" onClick={close} aria-label="Tutup menu" className="kaca flex size-9 shrink-0 items-center justify-center rounded-xl">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          <span className="px-3 pt-1 pb-1 text-[13px] font-semibold tracking-[0.18em] uppercase">Menu</span>
          {userLinks.filter((item) => nokosOpen || item[0] !== '/nokos').map((item) => (
            <NavLink key={item[0]} item={item} active={pathname === item[0]} onClick={close} />
          ))}
          {isAdmin && (
            <>
              <span className="px-3 pt-4 pb-1 text-[13px] font-semibold tracking-[0.18em] uppercase">Admin</span>
              {adminLinks.map((item) => (
                <NavLink key={item[0]} item={item} active={pathname === item[0]} onClick={close} />
              ))}
            </>
          )}
        </nav>

        <form action={logout}>
          <button className="flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-[17px] font-semibold transition-colors hover:bg-rose-400/20 hover:text-rose-200">
            <LogOut className="size-6" aria-hidden="true" />
            Keluar
          </button>
        </form>
      </aside>
    </>
  )
}

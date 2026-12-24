import { AuroraBackground } from '@/components/aurora-background'
import { Nav } from '@/components/nav'
import { RunningText } from '@/components/running-text'
import { requireUser } from '@/lib/auth'
import { isNokosAktif } from '@/lib/db'
import { getTeksBerjalan } from '@/lib/teks-berjalan'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  const nokosOpen = await isNokosAktif()
  // Kalau teks berjalan gagal dimuat, halaman tetap tampil
  const teks = await getTeksBerjalan().catch(() => [])
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <AuroraBackground />
      <Nav userId={user.id} username={user.username} isAdmin={user.role === 'ADMIN'} nokosOpen={nokosOpen}>
        <RunningText items={teks} />
      </Nav>
      <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-1 flex-col gap-6 p-4 md:p-10">{children}</main>
    </div>
  )
}

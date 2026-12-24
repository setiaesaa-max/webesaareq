import Image from 'next/image'
import { ShieldCheck, Upload } from 'lucide-react'
import { GenerateGmail, type GmailStatus } from '@/components/generate-gmail'
import { SetoranRoomForm } from '@/components/setoran-room-form'
import { LastCheckResultModal } from '@/components/last-check-modal'
import { Card, ClosedState, PageTitle, RulesNote, StatusPill } from '@/components/ui-kit'
import { requireUser } from '@/lib/auth'
import { getGenerateSettings, getRate, getSandiList, isSetoranBuka, isSetoranCheckerAktif, isSetoranModeBuka, one, query } from '@/lib/db'
import { rupiah } from '@/lib/format'
import { getLastCheckBatch, processSetoranQueue } from '@/lib/setoran-queue'

export const maxDuration = 300


export default async function Page() {
  const user = await requireUser()
  const [buka, generateOpen, bebasOpen, sandiList, rate, rules, photo, generateSettings, generatedCount, generatedHistory, checkerAktif, lastBatch] = await Promise.all([
    isSetoranBuka(),
    isSetoranModeBuka('generate'),
    isSetoranModeBuka('bebas'),
    getSandiList(),
    getRate(),
    one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', ['setoran_rules']),
    one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', ['setoran_photo']),
    getGenerateSettings(),
    one<{ count: number }>("SELECT COUNT(*)::int AS count FROM generated_gmail_usage WHERE user_id = $1 AND generated_at >= CURRENT_DATE", [user.id]),
    query<{ gmail: string; status: string | null }>("SELECT g.gmail, CASE WHEN lower(trim(COALESCE(s.checker_status, ''))) = 'captcha' THEN 'captcha' WHEN lower(trim(COALESCE(s.checker_status, ''))) = 'login' THEN 'login' WHEN s.checker_status = 'unregistered' THEN 'unregistered' WHEN s.checker_status IN ('system_error', 'rejected') THEN 'system_error' WHEN s.checker_status = 'failed' THEN 'failed' WHEN s.status = 'Dikembalikan' AND s.allow_resubmit = TRUE THEN 'resubmit' WHEN s.id IS NOT NULL THEN 'disetor' ELSE NULL END AS status FROM generated_gmails g LEFT JOIN LATERAL (SELECT id, checker_status, status, allow_resubmit FROM setoran WHERE lower(gmail) = lower(g.gmail) ORDER BY created_at DESC LIMIT 1) s ON TRUE WHERE g.user_id = $1 ORDER BY g.created_at DESC", [user.id]),
    isSetoranCheckerAktif(),
    getLastCheckBatch(user.id),
  ])

  if (lastBatch && (lastBatch.status === 'QUEUED' || lastBatch.status === 'PROCESSING')) {
    void processSetoranQueue()
  }

  return (
    <>
      <PageTitle sub={`Rate saat ini ${rupiah(rate)} per Gmail`} action={<StatusPill open={buka} />}>
        Setoran Masal
      </PageTitle>

      {photo?.value && (
        <div className="glass animate-fade-up overflow-hidden rounded-2xl [animation-delay:80ms]">
          <Image
            src={photo.value}
            alt="Informasi setoran Gmail"
            width={1200}
            height={675}
            className="h-auto w-full object-cover transition-transform duration-700 hover:scale-[1.02]"
          />
        </div>
      )}
      <GenerateGmail open={generateSettings.open} required={generateSettings.required} dailyLimit={generateSettings.dailyLimit} used={Number(generatedCount?.count ?? 0)} initialGmails={generatedHistory.map((row) => row.gmail)} initialStatuses={Object.fromEntries(generatedHistory.filter((row) => row.status).map((row) => [row.gmail, row.status! as GmailStatus])) as Record<string, GmailStatus>} />
      <div id="rules-setoran" className="scroll-mt-24 rounded-xl transition-shadow">
      <RulesNote>
        {rules?.value ??
          'PASTIKAN GMAIL SUDAH DIBUAT/TERDAFTAR. NAMA GMAIL MAX 3 DIGIT ANGKA, TIDAK BOLEH ADA . (TITIK) DAN PASSWORD GMAIL NYA BENAR SESUAI PILIHAN DI KOLOM PASSWORD.'}
      </RulesNote>
      </div>
      {checkerAktif && (
        <p className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-pretty">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>Setiap Gmail masuk antrian FIFO dan dicek otomatis. Hanya Gmail berstatus <b>login</b> yang masuk setoran. Jika checker menampilkan <b>Error sistem</b> atau gagal mengecek, Gmail bisa dicoba setor ulang.</span>
        </p>
      )}
      {buka ? (
        <Card title="1 Gmail = 1 baris" icon={<Upload />} className="[animation-delay:140ms]">
          <SetoranRoomForm generateOpen={generateOpen} bebasOpen={bebasOpen} sandiList={sandiList} />
        </Card>
      ) : (
        <ClosedState
          title="Setoran sedang ditutup"
          message="Admin sedang menutup setoran. Silakan kembali lagi nanti saat setoran dibuka."
        />
      )}
      <LastCheckResultModal initialBatch={lastBatch} />
    </>
  )
}

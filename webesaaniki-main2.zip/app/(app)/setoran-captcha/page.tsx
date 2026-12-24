import Image from 'next/image'
import { Send, ShieldCheck } from 'lucide-react'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { GmailTextarea } from '@/components/gmail-textarea'
import { Card, ClosedState, PageTitle, RulesNote, StatusPill } from '@/components/ui-kit'
import { kirimSetoran } from '@/lib/actions'
import { ensureSetoranSchema, getRate, isRoomBuka, getSandiList, one } from '@/lib/db'
import { inputCls, rupiah } from '@/lib/format'

export default async function Page() {
  await ensureSetoranSchema()
  const [buka, rate, captchaSandiList, rules, photo] = await Promise.all([
    isRoomBuka('captcha'),
    getRate('captcha'),
    getSandiList('captcha'),
    one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', ['setoran_rules']),
    one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', ['setoran_photo']),
  ])

  return (
    <>
      <PageTitle sub={`Rate saat ini ${rupiah(rate)} per Gmail`} action={<StatusPill open={buka} />}>
        Setor Gmail Captcha
      </PageTitle>
      {photo?.value && (
        <div className="glass animate-fade-up overflow-hidden rounded-2xl [animation-delay:80ms]">
          <Image
            src={photo.value}
            alt="Informasi setoran Gmail Captcha"
            width={1200}
            height={675}
            className="h-auto w-full object-cover transition-transform duration-700 hover:scale-[1.02]"
          />
        </div>
      )}
      {buka ? (
        <Card title="Room Gmail Captcha · 1 Gmail = 1 baris" icon={<ShieldCheck />} className="[animation-delay:140ms]">
          <ActionForm action={kirimSetoran} className="flex flex-col gap-5">
            <input type="hidden" name="room" value="captcha" />
            <GmailTextarea label="Daftar Gmail Captcha" />
            <RulesNote>
              {rules?.value ??
                'PASTIKAN GMAIL SUDAH DIBUAT/TERDAFTAR. NAMA GMAIL MAX 3 DIGIT ANGKA, TIDAK BOLEH ADA . (TITIK) DAN PASSWORD GMAIL NYA BENAR SESUAI PILIHAN DI KOLOM PASSWORD.'}
            </RulesNote>
            <label className="flex flex-col gap-2 text-sm font-medium">
              Password
              <select name="sandi" required defaultValue="" className={inputCls}>
                <option value="" disabled>
                  Pilih password
                </option>
                {captchaSandiList.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <SubmitButton size="lg" pendingText="Mengirim..." className="group sm:self-start">
              <Send data-icon="inline-start" className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              Kirim Setoran Captcha
            </SubmitButton>
          </ActionForm>
        </Card>
      ) : (
        <ClosedState
          title="Setoran sedang ditutup"
          message="Admin sedang menutup setoran. Silakan kembali lagi nanti saat setoran dibuka."
        />
      )}
    </>
  )
}

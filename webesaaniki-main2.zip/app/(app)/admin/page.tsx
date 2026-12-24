import { ActionForm, SubmitButton } from '@/components/action-form'
import { CopyGmailButton } from '@/components/copy-button'
import { GmailTextarea } from '@/components/gmail-textarea'
import { PushKeySetup } from '@/components/push-key-setup'
import { Button } from '@/components/ui/button'
import { Card, PageTitle, StatusPill } from '@/components/ui-kit'
import { SetoranHistory } from '@/components/admin/setoran-history'
import { aturCheckerSetoran, aturNokos, aturRoomSetoran, aturSetoran, buatPengumuman, bulkRate, bulkReturn, hapusPengumuman, hapusSetoranFoto, prosesGmail, ubahLeaderboard, ubahRate, ubahReferral, ubahRules, ubahSandi, ubahSetoranFoto, ubahGenerateSettings } from '@/lib/actions'
import { requireAdmin } from '@/lib/auth'
import { ensureReferralSchema, ensureSetoranSchema, getGenerateSettings, getLeaderboardSettings, getRate, getReferralSettings, getSandiList, isNokosAktif, isRoomBuka, isSetoranCheckerAktif, isSetoranModeBuka, one, query } from '@/lib/db'
import { Bell, Coins, ShieldCheck, KeyRound, ListChecks, Power, Trash2, Upload } from 'lucide-react'
import { inputCls, rupiah, tanggal } from '@/lib/format'
import { isPushConfigured } from '@/lib/push'

const STATUSES = ['Menunggu', 'Dicek', 'Disetujui', 'Ditolak']

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  await ensureSetoranSchema()
  await ensureReferralSchema()
  const { q = '', u = '', status = '', room = '' } = await searchParams
  const where: string[] = []
  const params: string[] = []
  if (q) params.push(`%${q}%`), where.push(`s.gmail ILIKE $${params.length}`)
  if (u) params.push(`%${u}%`), where.push(`u.username ILIKE $${params.length}`)
  if (STATUSES.includes(status)) params.push(status), where.push(`s.status = $${params.length}`)
  if (['good', 'captcha'].includes(room)) params.push(room), where.push(`COALESCE(s.room, 'good') = $${params.length}`)

  const [rows, gmailRows, referralSettings, leaderboardSettings, generateSettings, bukaGood, bukaCaptcha, bukaRoomGenerate, bukaRoomBebas, checkerAktif, nokosAktif, sandiList, captchaSandiList, rate, captchaRate, announcements, rules] = await Promise.all([
    query<{ gmail: string; sandi: string; username: string; created_at: string; status: string; nominal: number; rate: number; room: string }>(
      `SELECT s.gmail, s.sandi, u.username, s.created_at, s.status, s.nominal, s.rate, COALESCE(s.room, 'good') AS room FROM setoran s JOIN users u ON u.id = s.user_id ${
        where.length ? `WHERE ${where.join(' AND ')}` : ''
      } ORDER BY s.id DESC LIMIT 300`,
      params,
    ),
    query<{ gmail: string; sandi: string; created_at: string; status: string; room: string }>("SELECT gmail, sandi, created_at, status, COALESCE(room, 'good') AS room FROM setoran ORDER BY id"),
    getReferralSettings(),
    getLeaderboardSettings(),
    getGenerateSettings(),
    isRoomBuka('good'),
    isRoomBuka('captcha'),
    isSetoranModeBuka('generate'),
    isSetoranModeBuka('bebas'),
    isSetoranCheckerAktif(),
    isNokosAktif(),
    getSandiList(),
    getSandiList('captcha'),
    getRate(),
    getRate('captcha'),
    query<{ id: number; title: string; message: string; created_at: string }>('SELECT id, title, message, created_at FROM announcements ORDER BY id DESC'),
    one<{ value: string }>('SELECT value FROM app_content WHERE key = $1', ['setoran_rules']),
  ])
  return (
    <>
      <PageTitle sub={`${gmailRows.length} Gmail tersimpan`} action={<CopyGmailButton rows={gmailRows.map((r) => ({ gmail: r.gmail, sandi: r.sandi, createdAt: r.created_at, status: r.status, room: r.room }))} />}>
        Admin Setoran
      </PageTitle>

      <Card title="Pengumuman & Notifikasi HP" icon={<Bell />} className="border-primary/30 bg-primary/5">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <ActionForm action={buatPengumuman} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Judul penting</span>
              <input name="title" required maxLength={120} placeholder="Contoh: Jadwal pembayaran terbaru" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Isi pengumuman</span>
              <textarea name="message" required maxLength={2000} rows={4} placeholder="Tulis informasi yang perlu diketahui semua member..." className={inputCls} />
            </label>
            <SubmitButton size="lg" pendingText="Mengirim..." className="sm:self-start">Terbitkan & Kirim ke HP</SubmitButton>
          </ActionForm>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">Pengumuman tampil di dashboard dan dikirim ke HP member yang mengaktifkan notifikasi.</p>
            {announcements.length ? announcements.map((item) => (
              <article key={item.id} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="font-medium">{item.title}</h3>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{item.message}</p>
                  <time className="text-xs text-muted-foreground">{tanggal(item.created_at)}</time>
                </div>
                <ActionForm action={hapusPengumuman}>
                  <input type="hidden" name="id" value={item.id} />
                  <SubmitButton size="sm" variant="ghost" aria-label={`Hapus ${item.title}`} pendingText="...">
                    <Trash2 data-icon="inline-start" /> Hapus
                  </SubmitButton>
                </ActionForm>
              </article>
            )) : <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">Belum ada pengumuman.</p>}
          </div>
        </div>
      </Card>

      <Card title="Konfigurasi Notifikasi HP" icon={<Bell />}>
        <PushKeySetup configured={isPushConfigured()} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { room: 'good', label: 'Gmail Good', open: bukaGood },
          { room: 'captcha', label: 'Gmail Captcha', open: bukaCaptcha },
        ].map((item) => (
          <Card key={item.room} title={`Buka / Tutup ${item.label}`} icon={<Power />} action={<StatusPill open={item.open} />}>
            <ActionForm action={aturSetoran} className="flex flex-col gap-3">
              <input type="hidden" name="room" value={item.room} />
              <p className="text-sm text-muted-foreground text-pretty">Saat ditutup, user tidak bisa mengirim setoran baru ke room ini.</p>
              <div className="grid grid-cols-2 gap-2">
                <SubmitButton name="aksi" value="buka" size="lg" variant={item.open ? 'outline' : 'default'} disabled={item.open}>Buka</SubmitButton>
                <SubmitButton name="aksi" value="tutup" size="lg" variant="destructive" disabled={!item.open}>Tutup</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ))}

        {[
          { mode: 'generate', label: 'Room Generate', open: bukaRoomGenerate, desc: 'Khusus Gmail hasil Generate Gmail user. Saat ditutup, user tidak bisa menyetor lewat Room Generate di menu Setoran.' },
          { mode: 'bebas', label: 'Room Bebas', open: bukaRoomBebas, desc: 'Gmail apa saja boleh disetor. Saat ditutup, user tidak bisa menyetor lewat Room Bebas di menu Setoran.' },
        ].map((item) => (
          <Card key={item.mode} title={`Buka / Tutup ${item.label}`} icon={<Power />} action={<StatusPill open={item.open} />}>
            <ActionForm action={aturRoomSetoran} className="flex flex-col gap-3">
              <input type="hidden" name="mode" value={item.mode} />
              <p className="text-sm text-muted-foreground text-pretty">{item.desc} Berlaku bersama tombol Gmail Good di atas: bila Gmail Good ditutup, kedua room ikut tertutup.</p>
              <div className="grid grid-cols-2 gap-2">
                <SubmitButton name="aksi" value="buka" size="lg" variant={item.open ? 'outline' : 'default'} disabled={item.open}>Buka</SubmitButton>
                <SubmitButton name="aksi" value="tutup" size="lg" variant="destructive" disabled={!item.open}>Tutup</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ))}

        <Card title="Halaman Nokos OTP" icon={<Power />} action={<StatusPill open={nokosAktif} />}>
          <ActionForm action={aturNokos} className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground text-pretty">Saat dimatikan, menu dan halaman Nokos OTP otomatis tidak dapat diakses user.</p>
            <div className="grid grid-cols-2 gap-2">
              <SubmitButton name="aksi" value="aktif" size="lg" variant={nokosAktif ? 'outline' : 'default'} disabled={nokosAktif}>Hidupkan</SubmitButton>
              <SubmitButton name="aksi" value="mati" size="lg" variant="destructive" disabled={!nokosAktif}>Matikan</SubmitButton>
            </div>
          </ActionForm>
        </Card>

        <Card title="Checker Otomatis Setoran Good" icon={<ShieldCheck />} action={<StatusPill open={checkerAktif} />}>
          <ActionForm action={aturCheckerSetoran} className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground text-pretty">
              Saat aktif, setiap Gmail yang disetor ke room Good dicek otomatis. Hanya Gmail berstatus login yang lolos; status lain (captcha, disabled, gagal, dll) langsung ditolak dan tidak masuk setoran.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <SubmitButton name="aksi" value="aktif" size="lg" variant={checkerAktif ? 'outline' : 'default'} disabled={checkerAktif}>Hidupkan</SubmitButton>
              <SubmitButton name="aksi" value="mati" size="lg" variant="destructive" disabled={!checkerAktif}>Matikan</SubmitButton>
            </div>
          </ActionForm>
        </Card>

        <Card title="Foto Menu Setoran Gmail" icon={<Upload />}>
          <ActionForm action={ubahSetoranFoto} className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">Foto ini tampil di menu Setoran Gmail dan Captcha. Upload baru akan menggantikan foto lama.</p>
            <input type="file" name="foto" accept="image/*" required className={inputCls} />
            <SubmitButton size="lg" pendingText="Mengunggah..." className="sm:self-start">Tambah / Ganti Foto</SubmitButton>
          </ActionForm>
          <ActionForm action={hapusSetoranFoto} className="mt-3">
            <SubmitButton size="sm" variant="destructive" pendingText="Menghapus...">Hapus Foto</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Rules Setoran Gmail" icon={<KeyRound />}>
          <ActionForm action={ubahRules} className="flex flex-col gap-3">
            <textarea name="rules" rows={5} required maxLength={3000} defaultValue={rules?.value ?? ''} placeholder="Tulis aturan yang tampil di bawah kolom Gmail..." className={inputCls} />
            <SubmitButton size="lg" pendingText="Menyimpan..." className="sm:self-start">Simpan Rules</SubmitButton>
          </ActionForm>
        </Card>

        {[{ room: 'good', label: 'Gmail Good', values: sandiList }, { room: 'captcha', label: 'Gmail Captcha', values: captchaSandiList }].map((item) => (
          <Card key={item.room} title={`Password ${item.label}`} icon={<KeyRound />}>
            <ActionForm action={ubahSandi} className="flex flex-col gap-3">
              <input type="hidden" name="room" value={item.room} />
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">1 password per baris, khusus untuk room ini</span>
                <textarea name="sandi" rows={4} required defaultValue={item.values.join('\n')} key={item.values.join('|')} className={`${inputCls} font-mono`} />
              </label>
              <SubmitButton size="lg" pendingText="Menyimpan..." className="sm:self-start">Simpan Password</SubmitButton>
            </ActionForm>
          </Card>
        ))}

  <div className="grid gap-4 md:grid-cols-2">
  {[{ room: 'good', label: 'Gmail Good', value: rate }, { room: 'captcha', label: 'Gmail Captcha', value: captchaRate }].map((item) => (
  <Card key={item.room} title={`Rate ${item.label}: ${rupiah(item.value)} per Gmail`} icon={<Coins />}>
  <ActionForm action={ubahRate} className="flex flex-wrap items-end gap-2">
  <input type="hidden" name="room" value={item.room} />
  <label className="flex flex-1 flex-col gap-1.5 text-sm">Rate baru (Rp)<input name="rate" type="number" min={1} required className={inputCls} /></label>
  <SubmitButton size="lg">Simpan Rate</SubmitButton>
  </ActionForm>
  </Card>
  ))}
  </div>

        <Card title="Pengaturan Generate Gmail" icon={<Coins />}>
          <ActionForm action={ubahGenerateSettings} className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">Fitur Generate Gmail<select name="open" defaultValue={generateSettings.open ? '1' : '0'} className={inputCls}><option value="1">Buka</option><option value="0">Tutup</option></select></label>
            <label className="flex flex-col gap-1.5 text-sm">Setoran wajib hasil generate (hanya halaman Captcha; di menu Setoran atur lewat Room Generate / Bebas)<select name="required" defaultValue={generateSettings.required ? '1' : '0'} className={inputCls}><option value="0">Nonaktif</option><option value="1">Aktif</option></select></label>
            <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">Batas generate per user per hari (0 = tanpa batas)<input name="dailyLimit" type="number" min={0} max={100000} required defaultValue={generateSettings.dailyLimit} className={inputCls} /></label>
            <label className="flex flex-col gap-1.5 text-sm">Awalan tetap di setiap Gmail (contoh: esaa)<input name="prefix" type="text" maxLength={20} autoCapitalize="none" autoCorrect="off" placeholder="esaa" defaultValue={generateSettings.prefix} className={inputCls} /><span className="text-xs text-muted-foreground">Boleh huruf, angka, dan titik; kosongkan jika tanpa awalan.</span></label>
            <label className="flex flex-col gap-1.5 text-sm">Jumlah huruf random<input name="nameLength" type="number" min={2} max={20} required defaultValue={generateSettings.nameLength} className={inputCls} /></label>
            <label className="flex flex-col gap-1.5 text-sm">Jumlah digit di akhir<input name="numberLength" type="number" min={1} max={8} required defaultValue={generateSettings.numberLength} className={inputCls} /></label>
            <SubmitButton size="lg" pendingText="Menyimpan..." className="sm:col-span-2 sm:self-start">Simpan Pengaturan Generate</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Pengaturan Referral" icon={<Coins />}>
          <ActionForm action={ubahReferral} className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm"><span className="text-muted-foreground">Reward per target (Rp)</span><input name="reward" type="number" min={1} max={10000000} required defaultValue={referralSettings.reward} className={inputCls} /></label>
            <label className="flex flex-col gap-1.5 text-sm"><span className="text-muted-foreground">Target jumlah undangan</span><input name="threshold" type="number" min={1} max={10000} required defaultValue={referralSettings.threshold} className={inputCls} /></label>
            <label className="flex flex-col gap-1.5 text-sm"><span className="text-muted-foreground">Min. teman setor disetujui</span><input name="minActive" type="number" min={0} max={10000} required defaultValue={referralSettings.minActive} className={inputCls} /></label>
            <SubmitButton size="lg" pendingText="Menyimpan..." className="sm:col-span-3 sm:self-start">Simpan Pengaturan Referral</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Reward Leaderboard Mingguan" icon={<Coins />}>
          <ActionForm action={ubahLeaderboard} className="grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((rank) => <div key={rank} className="rounded-xl border border-white/10 p-3"><p className="mb-2 text-sm font-semibold">Top {rank}</p><label className="flex flex-col gap-1 text-xs text-muted-foreground">Reward (Rp)<input name={`reward${rank}`} type="number" min={1} required defaultValue={leaderboardSettings.rewards[rank - 1]} className={inputCls} /></label><label className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">Minimal Gmail disetujui<input name={`threshold${rank}`} type="number" min={1} required defaultValue={leaderboardSettings.thresholds[rank - 1]} className={inputCls} /></label></div>)}
            <SubmitButton size="lg" pendingText="Menyimpan..." className="sm:col-span-3 sm:self-start">Simpan Reward Leaderboard</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Approve / Reject Massal" icon={<ListChecks />}>
          <ActionForm
            action={prosesGmail}
            confirmField="gmail"
            confirmTemplates={{
              dicek: '{count} Gmail akan diubah ke Dicek. Yakin?',
              menunggu: '{count} Gmail akan diubah ke Menunggu. Yakin?',
              setujui: '{count} Gmail akan disetujui. Yakin?',
              tolak: '{count} Gmail akan ditolak. Yakin?',
            }}
            className="flex flex-col gap-4"
          >
            <GmailTextarea label="1 Gmail = 1 baris" />
            <p className="text-xs text-muted-foreground">Ubah ke Menunggu hanya berlaku untuk Gmail berstatus Dicek; status yang sudah disetujui atau ditolak tidak diubah.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SubmitButton name="aksi" value="dicek" className="min-h-12 w-full bg-sky-600 text-white hover:bg-sky-700">
                UBAH DICEK
              </SubmitButton>
              <SubmitButton name="aksi" value="menunggu" className="min-h-12 w-full bg-slate-600 text-white hover:bg-slate-700">
                UBAH KE MENUNGGU
              </SubmitButton>
              <SubmitButton name="aksi" value="setujui" className="min-h-12 w-full bg-emerald-700 text-white hover:bg-emerald-800">
                SETUJUI SEMUA
              </SubmitButton>
              <SubmitButton name="aksi" value="tolak" variant="destructive" className="min-h-12 w-full">
                TOLAK SEMUA
              </SubmitButton>
            </div>
          </ActionForm>
          <ActionForm action={bulkRate} confirmField="gmail" confirmTemplate="{count} Gmail akan diubah rate-nya. Lanjutkan?" className="mt-4 flex flex-col gap-3">
            <GmailTextarea label="Gmail ubah rate (1 Gmail = 1 baris)" />
            <div className="flex flex-wrap items-center gap-2"><input name="rate" type="number" min={1} max={10000000} required placeholder="Rate baru (Rp)" className={inputCls} /><SubmitButton>UBAH RATE GMAIL</SubmitButton></div>
          </ActionForm>
          <ActionForm action={bulkReturn} confirmField="gmail" confirmTemplate="{count} Gmail akan dikembalikan ke penyetor. Lanjutkan?" className="mt-4 flex flex-col gap-3">
            <GmailTextarea label="Gmail yang dikembalikan (1 Gmail = 1 baris)" />
            <div className="flex flex-wrap items-center gap-2">
              <select name="allowResubmit" defaultValue="false" className={inputCls} aria-label="Izin setor ulang"><option value="false">Tidak boleh setor ulang</option><option value="true">Boleh setor ulang</option></select>
              <SubmitButton className="bg-orange-600 text-white hover:bg-orange-700">KEMBALIKAN KE PENYETOR</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>

      <form className="flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Cari Gmail" aria-label="Cari Gmail" className={`${inputCls} sm:w-48`} />
        <input name="u" defaultValue={u} placeholder="Cari username" aria-label="Cari username" className={`${inputCls} sm:w-48`} />
        <select name="status" defaultValue={status} aria-label="Filter status" className={`${inputCls} sm:w-40`}>
          <option value="">Semua status</option>
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select name="room" defaultValue={room} aria-label="Filter room" className={`${inputCls} sm:w-40`}>
          <option value="">Semua room</option><option value="good">Gmail Good</option><option value="captcha">Gmail Captcha</option>
        </select>
        <Button type="submit" variant="outline" size="lg">
          Filter
        </Button>
      </form>

      <SetoranHistory rows={rows} />
    </>
  )
}

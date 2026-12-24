import { Megaphone } from 'lucide-react'
import { ActionForm, SubmitButton } from '@/components/action-form'
import { Card, PageTitle } from '@/components/ui-kit'
import { requireAdmin } from '@/lib/auth'
import { inputCls } from '@/lib/format'
import { getTeksBerjalan } from '@/lib/teks-berjalan'
import { hapusTeks, tambahTeks, ubahTeks } from '@/lib/teks-berjalan-actions'

export default async function Page() {
  await requireAdmin()
  const items = await getTeksBerjalan()

  return (
    <>
      <PageTitle sub="Tambah, ubah, atau hapus teks merah yang berjalan di bagian atas.">Teks Berjalan</PageTitle>

      <div className="max-w-2xl">
        <Card title="Kelola Teks Berjalan" icon={<Megaphone />}>
          <ActionForm action={tambahTeks} clearOnSuccess className="flex flex-col gap-3">
            <input name="isi" required maxLength={200} placeholder="Tulis teks baru" aria-label="Teks baru" className={inputCls} />
            <SubmitButton pendingText="Menyimpan...">Tambah Teks</SubmitButton>
          </ActionForm>

          <div className="mt-6 flex flex-col gap-4">
            {items.length === 0 && <p className="text-sm text-muted-foreground">Belum ada teks. Teks berjalan disembunyikan.</p>}
            {items.map((t) => (
              <div key={t.id} className="flex flex-col gap-2 rounded-xl border border-white/10 p-3">
                <ActionForm action={ubahTeks} className="flex flex-col gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <input key={t.isi} name="isi" required maxLength={200} defaultValue={t.isi} aria-label="Isi teks" className={inputCls} />
                  <SubmitButton variant="outline" pendingText="Menyimpan...">Simpan Perubahan</SubmitButton>
                </ActionForm>
                <ActionForm action={hapusTeks} confirmMessage="Hapus teks berjalan ini?" className="flex flex-col gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <SubmitButton variant="destructive" pendingText="Menghapus...">Hapus</SubmitButton>
                </ActionForm>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  )
}

import './teks-berjalan.css'

export function RunningText({ items }: { items: { id: number; isi: string }[] }) {
  if (!items.length) return null

  // Ulangi teks pendek supaya layar lebar tetap terisi penuh
  const panjang = items.reduce((n, t) => n + t.isi.length + 8, 0)
  const ulang = Math.ceil(300 / panjang)
  const list = Array.from({ length: ulang }, () => items).flat()

  return (
    <div className="teks-berjalan">
      <div className="teks-berjalan-jalur" style={{ animationDuration: `${panjang * ulang * 0.16}s` }}>
        {[0, 1].map((salinan) => (
          <div key={salinan} className="teks-berjalan-grup" aria-hidden={salinan === 1}>
            {list.map((t, i) => (
              <span key={`${t.id}-${i}`}>● {t.isi}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

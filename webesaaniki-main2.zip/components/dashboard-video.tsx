// Video dashboard dari file statis di web sendiri (bukan Blob).
// Taruh file di: public/videos/dashboard-v2.mp4
// Mau ganti video? Simpan sebagai file baru (mis. dashboard-v3.mp4) lalu ubah nama di bawah,
// supaya browser user mengunduh versi baru dan versi lama tetap dipakai dari cache.
const VIDEO_SRC = '/videos/dashboard-v2.mp4'

export function DashboardVideo() {
  return (
    <section aria-label="Video dashboard" className="glass animate-fade-up overflow-hidden rounded-2xl p-2 [animation-delay:60ms] md:p-3">
      <video
        src={VIDEO_SRC}
        autoPlay
        muted
        loop
        playsInline
        controls
        preload="metadata"
        className="aspect-video w-full rounded-xl bg-black"
      />
    </section>
  )
}

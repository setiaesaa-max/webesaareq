export const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`

export const tanggal = (s: string | Date) =>
  (s instanceof Date ? s : new Date(s)).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export const inputCls =
  'w-full rounded-xl border border-input bg-white/[0.03] px-3.5 py-2.5 text-sm text-foreground outline-none transition-all duration-300 placeholder:text-muted-foreground/60 hover:border-white/20 hover:bg-white/[0.05] focus-visible:border-primary focus-visible:bg-white/[0.06] focus-visible:ring-4 focus-visible:ring-primary/20'

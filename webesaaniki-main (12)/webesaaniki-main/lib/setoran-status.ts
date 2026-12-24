const statusLabels: Record<string, string> = {
  Menunggu: 'Menunggu',
  Dicek: 'Sedang di Cek',
  Disetujui: 'Disetujui',
  Ditolak: 'Ditolak',
  Dikembalikan: 'Dikembalikan',
}

export const labelStatusSetoran = (status: string) => statusLabels[status] ?? status

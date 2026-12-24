'use server'

import { revalidatePath } from 'next/cache'
import type { ActionState } from './actions'
import { requireAdmin } from './auth'
import { exec } from './db'
import { ensureTeksBerjalan } from './teks-berjalan'

const MAKS = 200

const ambilIsi = (f: FormData) => String(f.get('isi') ?? '').replace(/\s+/g, ' ').trim()

function selesai(msg: string): ActionState {
  revalidatePath('/', 'layout')
  return { ok: true, msg }
}

export async function tambahTeks(_: ActionState, f: FormData): Promise<ActionState> {
  await requireAdmin()
  await ensureTeksBerjalan()
  const isi = ambilIsi(f)
  if (!isi || isi.length > MAKS) return { msg: `Teks wajib diisi, maksimal ${MAKS} karakter` }
  await exec('INSERT INTO teks_berjalan(isi) VALUES ($1)', [isi])
  return selesai('Teks berjalan ditambahkan')
}

export async function ubahTeks(_: ActionState, f: FormData): Promise<ActionState> {
  await requireAdmin()
  await ensureTeksBerjalan()
  const id = Number(f.get('id'))
  const isi = ambilIsi(f)
  if (!Number.isInteger(id) || id < 1) return { msg: 'ID tidak valid' }
  if (!isi || isi.length > MAKS) return { msg: `Teks wajib diisi, maksimal ${MAKS} karakter` }
  await exec('UPDATE teks_berjalan SET isi = $1 WHERE id = $2', [isi, id])
  return selesai('Teks berjalan diubah')
}

export async function hapusTeks(_: ActionState, f: FormData): Promise<ActionState> {
  await requireAdmin()
  await ensureTeksBerjalan()
  const id = Number(f.get('id'))
  if (!Number.isInteger(id) || id < 1) return { msg: 'ID tidak valid' }
  await exec('DELETE FROM teks_berjalan WHERE id = $1', [id])
  return selesai('Teks berjalan dihapus')
}

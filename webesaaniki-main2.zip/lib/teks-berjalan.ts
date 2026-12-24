import 'server-only'
import { exec, query } from './db'

export type TeksBerjalan = { id: number; isi: string }

let schema: Promise<void> | undefined

export function ensureTeksBerjalan() {
  schema ??= exec(
    'CREATE TABLE IF NOT EXISTS teks_berjalan (id SERIAL PRIMARY KEY, isi TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())',
  )
    .then(() => undefined)
    .catch((e) => {
      schema = undefined // request berikutnya coba lagi
      throw e
    })
  return schema
}

export async function getTeksBerjalan() {
  await ensureTeksBerjalan()
  return query<TeksBerjalan>('SELECT id, isi FROM teks_berjalan ORDER BY id')
}

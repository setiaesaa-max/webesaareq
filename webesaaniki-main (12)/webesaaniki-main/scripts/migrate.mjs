import { readFileSync } from 'node:fs'
import { Pool } from '@neondatabase/serverless'

const pool = new Pool({ connectionString: process.env.DATABASE_URL_2 })
const sql = readFileSync(new URL('./001_init.sql', import.meta.url), 'utf8')
await pool.query(sql)
const { rows } = await pool.query(
  "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
)
console.log('tables:', rows.map((r) => r.table_name).join(', '))
await pool.end()

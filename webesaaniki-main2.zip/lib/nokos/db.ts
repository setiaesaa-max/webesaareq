import 'server-only'
import { attachDatabasePool } from '@vercel/functions'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

const connectionString = process.env.DATABASE_URL ?? process.env.POSTGRES_URL

if (!connectionString) {
  throw new Error('Database belum terhubung. Set DATABASE_URL.')
}

const g = globalThis as unknown as { nokosPool?: Pool }

export const pool = (g.nokosPool ??= new Pool({
  connectionString,
    max: 2,
  idleTimeoutMillis: 5_000,
  connectionTimeoutMillis: 10_000,
  ssl: connectionString.includes('localhost') ? undefined : { rejectUnauthorized: true },
}))

attachDatabasePool(pool)

export const db = drizzle(pool, { schema })

let schemaReady: Promise<void> | undefined

const NOKOS_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS nokos_settings (id TEXT PRIMARY KEY DEFAULT 'global', fee_percent INTEGER NOT NULL DEFAULT 20, otp_expiry_minutes INTEGER NOT NULL DEFAULT 20, resend_cooldown_seconds INTEGER NOT NULL DEFAULT 30, provider_config JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS nokos_wallets (user_id TEXT PRIMARY KEY, balance BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS nokos_orders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider_order_id TEXT NOT NULL, phone_number TEXT NOT NULL, country_code TEXT NOT NULL, country_name TEXT NOT NULL, service_id TEXT NOT NULL, service_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', otp TEXT, cost BIGINT NOT NULL DEFAULT 0, price BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, last_requested_at TIMESTAMPTZ, request_count INTEGER NOT NULL DEFAULT 0)`,
  `ALTER TABLE nokos_orders ADD COLUMN IF NOT EXISTS sms_revision INTEGER`,
  `CREATE INDEX IF NOT EXISTS nokos_orders_user_created_idx ON nokos_orders (user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS nokos_orders_status_created_idx ON nokos_orders (status, created_at)`,
  `CREATE TABLE IF NOT EXISTS nokos_transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, order_id TEXT, deposit_id TEXT, type TEXT NOT NULL, amount BIGINT NOT NULL, note TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS nokos_transactions_user_created_idx ON nokos_transactions (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS nokos_deposits (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider_reference TEXT NOT NULL, amount BIGINT NOT NULL, qr_payload TEXT, qr_image_url TEXT, payment_url TEXT, status TEXT NOT NULL DEFAULT 'pending', expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), credited_at TIMESTAMPTZ)`,
  `CREATE INDEX IF NOT EXISTS nokos_deposits_user_created_idx ON nokos_deposits (user_id, created_at)`,
  `ALTER TABLE nokos_deposits ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'buatqris'`,
  `ALTER TABLE nokos_deposits ADD COLUMN IF NOT EXISTS pay_amount BIGINT`,
]

export const ensureNokosSchema = () => {
  schemaReady ??= (async () => {
    for (const statement of NOKOS_SCHEMA_STATEMENTS) await pool.query(statement)
  })().catch((error) => {
    schemaReady = undefined
    throw error
  })
  return schemaReady
}

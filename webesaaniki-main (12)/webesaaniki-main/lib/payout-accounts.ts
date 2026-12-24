import 'server-only'
import { exec, one, query } from './db'
import { getUserProfile, type PayoutAccount, type PayoutAccounts } from './profile-storage'

type Row = { user_id?: number; dana_name: string | null; dana_number: string | null; seabank_name: string | null; seabank_number: string | null }

let schema: Promise<void> | undefined
function ensurePayoutSchema() {
  schema ??= Promise.resolve(
    exec(
      'CREATE TABLE IF NOT EXISTS user_payout_accounts (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, dana_name TEXT, dana_number TEXT, seabank_name TEXT, seabank_number TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    ),
  )
    .then(() => undefined)
    .catch((error) => {
      schema = undefined
      throw error
    })
  return schema
}

const empty = (): PayoutAccounts => ({ DANA: null, SeaBank: null })
const account = (name: string | null, number: string | null): PayoutAccount | null => (name || number ? { name: name ?? '', number: number ?? '' } : null)
const fromRow = (row: Row): PayoutAccounts => ({ DANA: account(row.dana_name, row.dana_number), SeaBank: account(row.seabank_name, row.seabank_number) })

export async function savePayoutAccounts(userId: number, accounts: PayoutAccounts) {
  await ensurePayoutSchema()
  await exec(
    `INSERT INTO user_payout_accounts (user_id, dana_name, dana_number, seabank_name, seabank_number, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (user_id) DO UPDATE SET dana_name = EXCLUDED.dana_name, dana_number = EXCLUDED.dana_number, seabank_name = EXCLUDED.seabank_name, seabank_number = EXCLUDED.seabank_number, updated_at = now()`,
    [userId, accounts.DANA?.name ?? null, accounts.DANA?.number ?? null, accounts.SeaBank?.name ?? null, accounts.SeaBank?.number ?? null],
  )
}

// Sumber utama: database. Bila user belum punya baris, data lama disalin sekali dari Blob (kalau Blob bisa diakses).
export async function getPayoutAccounts(userId: number): Promise<PayoutAccounts> {
  await ensurePayoutSchema()
  const row = await one<Row>('SELECT dana_name, dana_number, seabank_name, seabank_number FROM user_payout_accounts WHERE user_id = $1', [userId])
  if (row) return fromRow(row)
  try {
    const legacy = (await getUserProfile(userId)).payoutAccounts
    await savePayoutAccounts(userId, legacy)
    return legacy
  } catch (error) {
    console.error('Migrasi rekening dari Blob ditunda:', error)
    return empty()
  }
}

export async function getPayoutAccountsMany(userIds: number[]): Promise<Map<number, PayoutAccounts>> {
  const result = new Map<number, PayoutAccounts>()
  if (userIds.length === 0) return result
  await ensurePayoutSchema()
  const rows = await query<Row & { user_id: number }>(
    'SELECT user_id, dana_name, dana_number, seabank_name, seabank_number FROM user_payout_accounts WHERE user_id = ANY($1::int[])',
    [userIds],
  )
  for (const row of rows) result.set(row.user_id, fromRow(row))
  return result
}

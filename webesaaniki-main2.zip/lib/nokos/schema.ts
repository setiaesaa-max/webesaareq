import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

const timestampColumn = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestampColumn('createdAt').notNull().defaultNow(),
  updatedAt: timestampColumn('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestampColumn('expiresAt').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestampColumn('createdAt').notNull().defaultNow(),
  updatedAt: timestampColumn('updatedAt').notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId').notNull(),
}, (table) => [index('session_user_id_idx').on(table.userId)])

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId').notNull(),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestampColumn('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestampColumn('refreshTokenExpiresAt'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestampColumn('createdAt').notNull().defaultNow(),
  updatedAt: timestampColumn('updatedAt').notNull().defaultNow(),
}, (table) => [index('account_user_id_idx').on(table.userId)])

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestampColumn('expiresAt').notNull(),
  createdAt: timestampColumn('createdAt').notNull().defaultNow(),
  updatedAt: timestampColumn('updatedAt').notNull().defaultNow(),
})

export type OtpProviderConfig = {
  name: string
  baseUrl: string
  apiKey: string
  headerName: string
  headerPrefix: string
  purchasePath: string
  resendPath: string
  cancelPath?: string
  statusPath: string
}

export type PaymentProviderConfig = {
  name: string
  baseUrl: string
  apiKey: string
  headerName: string
  headerPrefix: string
  createPath: string
  statusPath: string
}

export type ProviderConfig = {
  otp: OtpProviderConfig
  payment: PaymentProviderConfig
}

export const nokosSettings = pgTable('nokos_settings', {
  id: text('id').primaryKey().default('global'),
  feePercent: integer('fee_percent').notNull().default(20),
  otpExpiryMinutes: integer('otp_expiry_minutes').notNull().default(20),
  resendCooldownSeconds: integer('resend_cooldown_seconds').notNull().default(30),
  providerConfig: jsonb('provider_config').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  updatedAt: timestampColumn('updated_at').notNull().defaultNow(),
})

export const nokosWallets = pgTable('nokos_wallets', {
  userId: text('user_id').primaryKey(),
  balance: bigint('balance', { mode: 'number' }).notNull().default(0),
  updatedAt: timestampColumn('updated_at').notNull().defaultNow(),
})

export const nokosOrders = pgTable('nokos_orders', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  providerOrderId: text('provider_order_id').notNull(),
  phoneNumber: text('phone_number').notNull(),
  countryCode: text('country_code').notNull(),
  countryName: text('country_name').notNull(),
  serviceId: text('service_id').notNull(),
  serviceName: text('service_name').notNull(),
  status: text('status').notNull().default('active'),
  otp: text('otp'),
  cost: bigint('cost', { mode: 'number' }).notNull().default(0),
  price: bigint('price', { mode: 'number' }).notNull(),
  createdAt: timestampColumn('created_at').notNull().defaultNow(),
  expiresAt: timestampColumn('expires_at').notNull(),
  lastRequestedAt: timestampColumn('last_requested_at'),
  requestCount: integer('request_count').notNull().default(0),
  smsRevision: integer('sms_revision'),
}, (table) => [
  index('nokos_orders_user_created_idx').on(table.userId, table.createdAt),
  index('nokos_orders_status_created_idx').on(table.status, table.createdAt),
])

export const nokosTransactions = pgTable('nokos_transactions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  orderId: text('order_id'),
  depositId: text('deposit_id'),
  type: text('type').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  note: text('note').notNull(),
  createdAt: timestampColumn('created_at').notNull().defaultNow(),
}, (table) => [index('nokos_transactions_user_created_idx').on(table.userId, table.createdAt)])

export const nokosDeposits = pgTable('nokos_deposits', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  providerReference: text('provider_reference').notNull(),
  provider: text('provider').notNull().default('buatqris'),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  payAmount: bigint('pay_amount', { mode: 'number' }),
  qrPayload: text('qr_payload'),
  qrImageUrl: text('qr_image_url'),
  paymentUrl: text('payment_url'),
  status: text('status').notNull().default('pending'),
  expiresAt: timestampColumn('expires_at'),
  createdAt: timestampColumn('created_at').notNull().defaultNow(),
  creditedAt: timestampColumn('credited_at'),
}, (table) => [
  index('nokos_deposits_user_created_idx').on(table.userId, table.createdAt),
])

export const applicationSchema = {
  user,
  session,
  account,
  verification,
  nokosSettings,
  nokosWallets,
  nokosOrders,
  nokosTransactions,
  nokosDeposits,
}

import type { NextFunction, Request, Response } from 'express';
import pg, { type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

const { Pool } = pg;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    remember_me BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at)`,
  `CREATE TABLE IF NOT EXISTS wallets (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    balance NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
    is_vip BOOLEAN NOT NULL DEFAULT FALSE,
    last_redeem_code TEXT,
    last_log_order_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_leaderboard (
    id TEXT PRIMARY KEY,
    week_start TEXT NOT NULL,
    user_display TEXT NOT NULL,
    weekly_deposits NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (weekly_deposits >= 0),
    is_vip BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_weekly_leaderboard_week ON weekly_leaderboard (week_start, weekly_deposits DESC)`,
  `CREATE TABLE IF NOT EXISTS redeem_codes (
    code TEXT PRIMARY KEY,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    redeemed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    redeemed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS referral_codes (
    code TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_referral_codes_owner ON referral_codes (owner_id)`,
  `CREATE TABLE IF NOT EXISTS referrals (
    referred_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    referrer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    referral_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
    deposit_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reward_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals (referrer_id)`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    issue_type TEXT NOT NULL DEFAULT 'Other',
    related_purchase TEXT NOT NULL DEFAULT 'None',
    order_ref TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    message_count INTEGER NOT NULL DEFAULT 1,
    proof_names JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tickets_owner ON tickets (owner_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ticket_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'admin', 'system')),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages (ticket_id, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS partner_applications (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('seller', 'reseller')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    message TEXT NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_apps_owner ON partner_applications (owner_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_application_messages (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES partner_applications(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'admin')),
    body TEXT NOT NULL,
    attachment_names JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_partner_app_msgs_app ON partner_application_messages (application_id, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS card_bases (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    refundable BOOLEAN NOT NULL DEFAULT TRUE,
    valid_rate INTEGER NOT NULL DEFAULT 80 CHECK (valid_rate >= 0 AND valid_rate <= 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // HUNK A — card_number / expiry / cvv added. card_number is nullable so
  // pre-existing rows survive; VARCHAR(19) is the longest possible PAN.
  `CREATE TABLE IF NOT EXISTS card_inventory (
    id TEXT PRIMARY KEY,
    card_number VARCHAR(19),
    expiry TEXT NOT NULL DEFAULT '',
    cvv TEXT NOT NULL DEFAULT '',
    last4 TEXT NOT NULL,
    bin TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT '',
    issuer TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '-',
    zip TEXT NOT NULL DEFAULT '',
    base_name TEXT NOT NULL,
    price_per_card NUMERIC(12, 2) NOT NULL CHECK (price_per_card >= 0),
    refundable BOOLEAN NOT NULL DEFAULT TRUE,
    has_email BOOLEAN NOT NULL DEFAULT FALSE,
    has_phone BOOLEAN NOT NULL DEFAULT FALSE,
    has_name BOOLEAN NOT NULL DEFAULT FALSE,
    has_full_address BOOLEAN NOT NULL DEFAULT FALSE,
    has_ip_address BOOLEAN NOT NULL DEFAULT FALSE,
    has_user_agent BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_card_inventory_status ON card_inventory (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    base_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    bins JSONB NOT NULL DEFAULT '[]'::jsonb,
    price_per_card NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Pending', 'Completed', 'Refunded')),
    refund_policy TEXT NOT NULL DEFAULT 'Refundable' CHECK (refund_policy IN ('Refundable', 'Non-refundable')),
    cards JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_owner ON orders (owner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS refund_checks (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_refund_checks_owner ON refund_checks (owner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS account_deletion_requests (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS deposits (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_display TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    week_start TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'admin_deposit' CHECK (source IN ('admin_deposit', 'crypto_deposit')),
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_deposits_owner ON deposits (owner_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_deposits_week ON deposits (week_start)`,
  `CREATE TABLE IF NOT EXISTS deposit_requests (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('crypto', 'cashapp', 'chime', 'paypal')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'expired', 'rejected')),
    note_code TEXT NOT NULL DEFAULT '',
    destination TEXT NOT NULL DEFAULT '',
    coin_symbol TEXT NOT NULL DEFAULT '',
    network_label TEXT NOT NULL DEFAULT '',
    pay_currency TEXT NOT NULL DEFAULT '',
    pay_amount NUMERIC(20, 8) NOT NULL DEFAULT 0,
    pay_address TEXT NOT NULL DEFAULT '',
    payment_id TEXT NOT NULL DEFAULT '',
    gateway_status TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_deposit_requests_owner ON deposit_requests (owner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    message TEXT NOT NULL,
    link TEXT NOT NULL DEFAULT '',
    banner_color TEXT NOT NULL DEFAULT '#be123c',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements (active, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS discount_codes (
    code TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
    value NUMERIC(12, 2) NOT NULL CHECK (value > 0),
    min_order NUMERIC(12, 2) NOT NULL DEFAULT 0,
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS log_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS log_products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    card_label TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    price_prefix TEXT NOT NULL DEFAULT 'exact' CHECK (price_prefix IN ('exact', 'from')),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    sold_count INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
    is_hot BOOLEAN NOT NULL DEFAULT FALSE,
    layout_style TEXT NOT NULL DEFAULT 'featured' CHECK (layout_style IN ('featured', 'tile')),
    accent_color TEXT NOT NULL DEFAULT '#2563eb',
    label_color TEXT NOT NULL DEFAULT '#ffffff',
    image_url TEXT NOT NULL DEFAULT '',
    badge_text TEXT NOT NULL DEFAULT '',
    delivery_note TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    last_order_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_log_products_active ON log_products (active, sort_order ASC)`,
  `CREATE TABLE IF NOT EXISTS log_orders (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_username TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_title TEXT NOT NULL,
    category_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
    total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed', 'Refunded')),
    delivery_content TEXT NOT NULL DEFAULT '',
    delivery_note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_log_orders_owner ON log_orders (owner_id, created_at DESC)`,
];

let pool: pg.Pool | null = null;
let poolUrl: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;
let cardPanReadyPromise: Promise<void> | null = null;

function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

export function isDatabaseConfigured(): boolean {
  const url = getDatabaseUrl();
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL?.toLowerCase() === 'false') {
    return false;
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export type PoolerMode = 'transaction' | 'session' | 'direct' | 'other' | 'none';

export function getPoolerInfo(): {
  poolerMode: PoolerMode;
  autoSwitchedToTransactionPooler: boolean;
} {
  const url = getDatabaseUrl();
  if (!isDatabaseConfigured()) {
    return { poolerMode: 'none', autoSwitchedToTransactionPooler: false };
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port || '5432';
    const keepSession = process.env.DATABASE_KEEP_SESSION_POOLER?.toLowerCase() === 'true';
    if (host.endsWith('.pooler.supabase.com')) {
      if (port === '6543') {
        return { poolerMode: 'transaction', autoSwitchedToTransactionPooler: false };
      }
      if (port === '5432' && !keepSession) {
        return { poolerMode: 'transaction', autoSwitchedToTransactionPooler: true };
      }
      return { poolerMode: 'session', autoSwitchedToTransactionPooler: false };
    }
    if (host.endsWith('.supabase.co')) {
      return { poolerMode: 'direct', autoSwitchedToTransactionPooler: false };
    }
    return { poolerMode: 'other', autoSwitchedToTransactionPooler: false };
  } catch {
    return { poolerMode: 'other', autoSwitchedToTransactionPooler: false };
  }
}

function normalizeConnectionString(rawUrl: string, useSsl: boolean): string {
  try {
    const parsed = new URL(rawUrl);
    if (useSsl) {
      // In pg v8, sslmode=require in the URL overrides `ssl: { rejectUnauthorized: false }`
      // and causes SELF_SIGNED_CERT_IN_CHAIN against Supabase poolers.
      parsed.searchParams.delete('sslmode');
      parsed.searchParams.delete('sslrootcert');
      parsed.searchParams.delete('sslcert');
      parsed.searchParams.delete('sslkey');
    }
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port || '5432';
    const keepSession = process.env.DATABASE_KEEP_SESSION_POOLER?.toLowerCase() === 'true';
    // Supabase Session Pooler (port 5432) caps total clients tightly across dev/preview/serverless.
    // All queries in this app are stateless/unnamed, so Transaction Pooler (port 6543) is safe and prevents MaxClientsInSessionMode.
    if (host.endsWith('.pooler.supabase.com') && port === '5432' && !keepSession) {
      parsed.port = '6543';
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

interface RawPgError {
  code?: string;
  message?: string;
  cause?: RawPgError;
  errors?: RawPgError[];
}

function unwrapPgError(err: unknown): { code: string; message: string; rawCodes: string[] } {
  const queue: (RawPgError | null | undefined)[] = [err as RawPgError | null | undefined];
  const visited = new Set<object>();
  const rawCodes: string[] = [];
  const messages: string[] = [];

  while (queue.length > 0 && visited.size < 16) {
    const current = queue.shift();
    if (!current || typeof current !== 'object') continue;
    if (visited.has(current)) continue;
    visited.add(current);

    if (typeof current.code === 'string' && current.code && !rawCodes.includes(current.code)) {
      rawCodes.push(current.code);
    }
    if (typeof current.message === 'string' && current.message.trim()) {
      messages.push(current.message.trim());
    }
    if (current.cause) {
      queue.push(current.cause);
    }
    if (Array.isArray(current.errors)) {
      for (const child of current.errors) {
        queue.push(child);
      }
    }
  }

  return {
    code: rawCodes[0] || '',
    message: messages.join(' | '),
    rawCodes,
  };
}

function isTransientConnectionError(err: unknown): boolean {
  const { rawCodes, message } = unwrapPgError(err);
  if (
    rawCodes.some((code) =>
      code === 'ECONNRESET' ||
      code === 'ETIMEDOUT' ||
      code === 'EPIPE' ||
      code === '57P01' ||
      code === '57P02' ||
      code === '57P03' ||
      code === '53300' ||
      code === '08006' ||
      code === '08003' ||
      code === '08001'
    )
  ) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes('connection terminated') ||
    lower.includes('timeout expired') ||
    lower.includes('maxclientsinsessionmode') ||
    lower.includes('max clients reached')
  );
}

export function classifyDatabaseError(err: unknown): {
  status: number;
  code: string;
  message: string;
} | null {
  const { rawCodes, message } = unwrapPgError(err);
  const lower = message.toLowerCase();
  const hasCode = (target: string) => rawCodes.includes(target);

  if (hasCode('DB_NOT_CONFIGURED')) {
    return {
      status: 503,
      code: 'DB_NOT_CONFIGURED',
      message:
        'Supabase database is not configured yet. Set DATABASE_URL in your environment variables.',
    };
  }
  if (hasCode('DB_CONFIG_INVALID')) {
    return {
      status: 503,
      code: 'DB_CONFIG_INVALID',
      message:
        'DATABASE_URL format is invalid. Check your Supabase connection string (URL-encode special characters in the password).',
    };
  }
  if (
    hasCode('XX000') &&
    (lower.includes('tenant or user not found') || lower.includes('no such user'))
  ) {
    return {
      status: 503,
      code: 'DB_TENANT_NOT_FOUND',
      message:
        'Supabase pooler rejected the project user. Copy the exact Transaction Pooler URI from Supabase (username must be postgres.<project-ref>).',
    };
  }
  if (lower.includes('tenant or user not found')) {
    return {
      status: 503,
      code: 'DB_TENANT_NOT_FOUND',
      message:
        'Supabase pooler rejected the project user. Copy the exact Transaction Pooler URI from Supabase (username must be postgres.<project-ref>).',
    };
  }
  if (
    hasCode('SELF_SIGNED_CERT_IN_CHAIN') ||
    hasCode('DEPTH_ZERO_SELF_SIGNED_CERT') ||
    hasCode('UNABLE_TO_VERIFY_LEAF_SIGNATURE') ||
    hasCode('UNABLE_TO_GET_ISSUER_CERT_LOCALLY') ||
    hasCode('ERR_TLS_CERT_ALTNAME_INVALID') ||
    hasCode('CERT_HAS_EXPIRED') ||
    lower.includes('self-signed certificate') ||
    lower.includes('does not support ssl')
  ) {
    return {
      status: 503,
      code: 'DB_SSL_ERROR',
      message:
        'Database SSL verification failed. Check DATABASE_URL (remove sslmode=verify-full) or set DATABASE_SSL=false for local databases.',
    };
  }
  if (
    hasCode('28P01') ||
    hasCode('28000') ||
    hasCode('08P01') ||
    lower.includes('password authentication failed') ||
    lower.includes('client password must be a string') ||
    lower.includes('sasl') ||
    lower.includes('no pg_hba.conf entry')
  ) {
    return {
      status: 503,
      code: 'DB_AUTH_FAILED',
      message:
        'Database authentication failed. Check the password in DATABASE_URL (URL-encode special characters).',
    };
  }
  if (
    hasCode('ENETUNREACH') ||
    hasCode('EHOSTUNREACH') ||
    hasCode('EADDRNOTAVAIL') ||
    hasCode('ENOTFOUND') ||
    hasCode('EAI_AGAIN') ||
    lower.includes('getaddrinfo')
  ) {
    return {
      status: 503,
      code: 'DB_UNREACHABLE',
      message:
        'Database host is unreachable. Use the Supabase Transaction Pooler URL (pooler.supabase.com:6543), not the direct IPv6 host.',
    };
  }
  if (
    hasCode('53300') ||
    lower.includes('maxclientsinsessionmode') ||
    lower.includes('max clients reached') ||
    lower.includes('too many clients')
  ) {
    return {
      status: 503,
      code: 'DB_POOL_LIMIT',
      message:
        'Supabase connection limit reached. Switch DATABASE_URL to the Transaction Pooler URL (port 6543).',
    };
  }
  if (
    hasCode('ECONNREFUSED') ||
    hasCode('ETIMEDOUT') ||
    lower.includes('timeout expired') ||
    lower.includes('connection timeout')
  ) {
    return {
      status: 503,
      code: 'DB_TIMEOUT',
      message:
        'Unable to reach the Supabase database (connection timed out). Confirm the project is active and DATABASE_URL uses the pooler URI.',
    };
  }
  if (
    hasCode('ECONNRESET') ||
    hasCode('EPIPE') ||
    hasCode('08001') ||
    hasCode('08003') ||
    hasCode('08006') ||
    hasCode('57P01') ||
    hasCode('57P02') ||
    hasCode('57P03') ||
    lower.includes('connection terminated')
  ) {
    return {
      status: 503,
      code: 'DB_CONNECTION_LOST',
      message:
        'Database connection was dropped by Supabase. Confirm the project is active and switch DATABASE_URL to the Transaction Pooler URL (port 6543).',
    };
  }
  if (hasCode('3D000')) {
    return {
      status: 503,
      code: 'DB_NOT_FOUND',
      message: 'Configured PostgreSQL database does not exist. Check DATABASE_URL.',
    };
  }
  if (hasCode('42P01')) {
    return {
      status: 503,
      code: 'DB_SCHEMA_MISSING',
      message: 'Database tables are missing. Run supabase/schema.sql in Supabase SQL Editor.',
    };
  }
  if (hasCode('42703') || hasCode('42883') || hasCode('42704')) {
    return {
      status: 503,
      code: 'DB_SCHEMA_OUTDATED',
      message: 'Database schema is out of date. Re-run supabase/schema.sql in Supabase SQL Editor.',
    };
  }
  if (hasCode('42501')) {
    return {
      status: 503,
      code: 'DB_PERMISSION_DENIED',
      message: 'Database user lacks permission for this operation. Check DATABASE_URL.',
    };
  }
  if (hasCode('XX000')) {
    return {
      status: 503,
      code: 'DB_SERVER_ERROR',
      message:
        'Supabase returned a database configuration error. Verify your DATABASE_URL Transaction Pooler URI and project status.',
    };
  }
  return null;
}

export async function probeDatabase(): Promise<{
  reachable: boolean;
  errorCode?: string;
  errorMessage?: string;
  pgCode?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      reachable: false,
      errorCode: 'DB_NOT_CONFIGURED',
      errorMessage:
        'Supabase database is not configured yet. Set DATABASE_URL in your environment variables.',
    };
  }
  try {
    await query('SELECT 1 FROM users LIMIT 1');
    return { reachable: true };
  } catch (err) {
    const classified = classifyDatabaseError(err);
    if (classified) {
      return {
        reachable: false,
        errorCode: classified.code,
        errorMessage: classified.message,
      };
    }
    const { code } = unwrapPgError(err);
    const safeCode = /^[A-Za-z0-9_]{2,32}$/.test(code) ? code : undefined;
    return {
      reachable: false,
      errorCode: 'DB_UNKNOWN_ERROR',
      ...(safeCode ? { pgCode: safeCode } : {}),
    };
  }
}

export function getPool(): pg.Pool {
  const url = getDatabaseUrl();
  if (!isDatabaseConfigured()) {
    const err = new Error(
      'Supabase database is not configured yet. Add DATABASE_URL to your environment variables.'
    ) as Error & { code?: string; status?: number };
    err.code = 'DB_NOT_CONFIGURED';
    err.status = 503;
    throw err;
  }

  if (!pool || poolUrl !== url) {
    if (pool) {
      void pool.end().catch(() => undefined);
    }
    poolUrl = url;
    schemaReadyPromise = null;
    cardPanReadyPromise = null;
    const useSsl = shouldUseSsl(url);
    const normalizedUrl = normalizeConnectionString(url, useSsl);
    const isServerless = Boolean(process.env.VERCEL);
    try {
      pool = new Pool({
        connectionString: normalizedUrl,
        ssl: useSsl ? { rejectUnauthorized: false } : undefined,
        max: Number(process.env.DATABASE_POOL_MAX) || (isServerless ? 2 : 3),
        idleTimeoutMillis: isServerless ? 2_000 : 5_000,
        connectionTimeoutMillis: 15_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        allowExitOnIdle: true,
      });
    } catch (err) {
      pool = null;
      poolUrl = null;
      console.error('Invalid DATABASE_URL configuration:', err);
      const cfgErr = new Error(
        'DATABASE_URL format is invalid. Check your Supabase connection string (URL-encode special characters in the password).'
      ) as Error & { code?: string; status?: number };
      cfgErr.code = 'DB_CONFIG_INVALID';
      cfgErr.status = 503;
      throw cfgErr;
    }
    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err.message);
    });
  }

  return pool;
}

export async function ensureSchema(): Promise<void> {
  if (schemaReadyPromise) {
    return schemaReadyPromise;
  }

  schemaReadyPromise = (async () => {
    const activePool = getPool();
    let client: PoolClient;
    try {
      client = await activePool.connect();
    } catch (connectErr) {
      if (!isTransientConnectionError(connectErr)) {
        throw connectErr;
      }
      await new Promise((r) => setTimeout(r, 150));
      client = await activePool.connect();
    }
    try {
      // Fast path: if schema already exists (e.g. applied via supabase/schema.sql), skip DDL
      try {
        await client.query(`SELECT 1 FROM users LIMIT 1`);
        await client.query(`SELECT 1 FROM log_orders LIMIT 1`);
        return;
      } catch (probeErr) {
        const { rawCodes } = unwrapPgError(probeErr);
        // Only run DDL when a table is actually missing (42P01); rethrow connectivity/auth errors
        if (!rawCodes.includes('42P01')) {
          throw probeErr;
        }
      }
      for (const stmt of SCHEMA_STATEMENTS) {
        try {
          await client.query(stmt);
        } catch (ddlErr) {
          const { rawCodes } = unwrapPgError(ddlErr);
          // Concurrent cold-start instances running CREATE TABLE IF NOT EXISTS can race on pg_type
          if (rawCodes.includes('42P07') || rawCodes.includes('23505')) {
            continue;
          }
          throw ddlErr;
        }
      }
    } finally {
      client.release();
    }
  })().catch((err) => {
    schemaReadyPromise = null;
    console.error('Database schema initialization failed:', err);
    const classified = classifyDatabaseError(err);
    const wrapped = new Error(
      classified?.message ?? 'Unable to initialize database schema.',
      { cause: err }
    ) as Error & { code?: string; status?: number };
    if (classified) {
      wrapped.code = classified.code;
      wrapped.status = classified.status;
    }
    throw wrapped;
  });

  return schemaReadyPromise;
}

// HUNK B — ensureSchema() fast-paths past all DDL once users/log_orders exist,
// so existing databases need this separate, cached migration. Idempotent.
export function ensureCardPanColumns(): Promise<void> {
  cardPanReadyPromise ??= (async () => {
    await query(
      `ALTER TABLE card_inventory ADD COLUMN IF NOT EXISTS card_number VARCHAR(19);
       ALTER TABLE card_inventory ADD COLUMN IF NOT EXISTS expiry TEXT NOT NULL DEFAULT '';
       ALTER TABLE card_inventory ADD COLUMN IF NOT EXISTS cvv TEXT NOT NULL DEFAULT '';`
    );
    await query(
      `CREATE INDEX IF NOT EXISTS idx_card_inventory_pan_match ON card_inventory (bin, last4);`
    );
  })().catch((err) => {
    cardPanReadyPromise = null;
    throw err;
  });
  return cardPanReadyPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  await ensureSchema();
  try {
    return await getPool().query<T>(text, params);
  } catch (err) {
    if (isTransientConnectionError(err)) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        return await getPool().query<T>(text, params);
      } catch (retryErr) {
        console.error('Database query retry failed:', retryErr);
        const classified = classifyDatabaseError(retryErr);
        const wrapped = new Error(
          classified?.message ?? 'Database operation failed.',
          { cause: retryErr }
        ) as Error & { code?: string; status?: number };
        if (classified) {
          wrapped.code = classified.code;
          wrapped.status = classified.status;
        }
        throw wrapped;
      }
    }
    console.error('Database query failed:', err);
    const classified = classifyDatabaseError(err);
    const wrapped = new Error(
      classified?.message ?? 'Database operation failed.',
      { cause: err }
    ) as Error & { code?: string; status?: number };
    if (classified) {
      wrapped.code = classified.code;
      wrapped.status = classified.status;
    }
    throw wrapped;
  }
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export function requireDbConfigured(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      code: 'DB_NOT_CONFIGURED',
      error:
        'Supabase database is not configured yet. Set DATABASE_URL in your environment variables.',
    });
    return;
  }
  next();
}
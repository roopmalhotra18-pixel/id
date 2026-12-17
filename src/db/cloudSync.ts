import { createClient, Client as LibsqlClient } from '@libsql/client';
import type { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

export type CloudEngine = 'sqlite' | 'postgres' | 'libsql';

let pgPool: Pool | null = null;
let libsqlClient: LibsqlClient | null = null;
let activeEngine: CloudEngine = 'sqlite';
let syncPending = false;
let syncRunning = false;
let localDbRef: DatabaseSync | null = null;

function isLocalHostname(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function getCloudEngine(): CloudEngine {
  return activeEngine;
}

const PG_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'active',
    plan_id TEXT NOT NULL DEFAULT 'free',
    plan_status TEXT NOT NULL DEFAULT 'active',
    plan_expires_at TEXT NOT NULL DEFAULT '',
    trial_ends_at TEXT NOT NULL DEFAULT '',
    last_backup_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subscription_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_plan TEXT NOT NULL,
    amount_inr INTEGER NOT NULL,
    payment_reference TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS school_batches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_name TEXT NOT NULL,
    batch_name TEXT NOT NULL,
    academic_year TEXT NOT NULL,
    share_token TEXT NOT NULL UNIQUE,
    form_paused INTEGER NOT NULL DEFAULT 0,
    teacher_instructions TEXT NOT NULL,
    form_fields_json TEXT NOT NULL,
    template_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS batch_students (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL REFERENCES school_batches(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    roll_number TEXT NOT NULL,
    father_name TEXT NOT NULL DEFAULT '',
    mother_name TEXT NOT NULL DEFAULT '',
    dob TEXT NOT NULL DEFAULT '',
    blood_group TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    submitted_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    ticket_code TEXT NOT NULL,
    user_id TEXT,
    source TEXT NOT NULL,
    school_name TEXT NOT NULL,
    requester_name TEXT NOT NULL,
    phone_or_email TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    studio_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payment_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'razorpay',
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT NOT NULL DEFAULT '',
    razorpay_signature TEXT NOT NULL DEFAULT '',
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'created',
    verified_via TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

const TABLE_SPECS = [
  {
    name: 'users',
    pk: 'id',
    cols: [
      'id',
      'email',
      'full_name',
      'business_name',
      'password_salt',
      'password_hash',
      'role',
      'status',
      'plan_id',
      'plan_status',
      'plan_expires_at',
      'trial_ends_at',
      'last_backup_at',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'platform_settings',
    pk: 'key',
    cols: ['key', 'value'],
  },
  {
    name: 'sessions',
    pk: 'sid',
    cols: ['sid', 'user_id', 'expires_at', 'revoked_at', 'created_at'],
  },
  {
    name: 'subscription_requests',
    pk: 'id',
    cols: [
      'id',
      'user_id',
      'requested_plan',
      'amount_inr',
      'payment_reference',
      'notes',
      'status',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'customers',
    pk: 'id',
    cols: [
      'id',
      'user_id',
      'full_name',
      'email',
      'phone',
      'company',
      'address',
      'notes',
      'status',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'school_batches',
    pk: 'id',
    cols: [
      'id',
      'user_id',
      'school_name',
      'batch_name',
      'academic_year',
      'share_token',
      'form_paused',
      'teacher_instructions',
      'form_fields_json',
      'template_json',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'batch_students',
    pk: 'id',
    cols: [
      'id',
      'batch_id',
      'user_id',
      'full_name',
      'class_name',
      'roll_number',
      'father_name',
      'mother_name',
      'dob',
      'blood_group',
      'phone',
      'address',
      'photo_url',
      'submitted_by',
      'updated_at',
    ],
  },
  {
    name: 'support_tickets',
    pk: 'id',
    cols: [
      'id',
      'ticket_code',
      'user_id',
      'source',
      'school_name',
      'requester_name',
      'phone_or_email',
      'category',
      'subject',
      'message',
      'status',
      'studio_note',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'payment_transactions',
    pk: 'id',
    cols: [
      'id',
      'user_id',
      'plan_id',
      'provider',
      'razorpay_order_id',
      'razorpay_payment_id',
      'razorpay_signature',
      'amount_cents',
      'currency',
      'status',
      'verified_via',
      'created_at',
      'updated_at',
    ],
  },
] as const;

export async function initCloudSync(sqlite: DatabaseSync): Promise<CloudEngine> {
  localDbRef = sqlite;
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl || databaseUrl.startsWith('file:')) {
    activeEngine = 'sqlite';
    return activeEngine;
  }

  if (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://')) {
    pgPool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocalHostname(databaseUrl) ? undefined : { rejectUnauthorized: false },
      max: 5,
    });
    for (const ddl of PG_SCHEMA_STATEMENTS) {
      await pgPool.query(ddl);
    }
    await pgPool.query(
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_backup_at TEXT NOT NULL DEFAULT ''"
    );
    await pgPool.query(
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_ends_at TEXT NOT NULL DEFAULT ''"
    );
    activeEngine = 'postgres';
    await hydrateLocalFromPostgres(sqlite, pgPool);
    return activeEngine;
  }

  if (
    databaseUrl.startsWith('libsql://') ||
    databaseUrl.startsWith('https://') ||
    databaseUrl.startsWith('http://')
  ) {
    const authToken = (
      process.env.DATABASE_AUTH_TOKEN ||
      process.env.LIBSQL_AUTH_TOKEN ||
      ''
    ).trim();
    libsqlClient = createClient({
      url: databaseUrl,
      authToken: authToken || undefined,
    });
    for (const ddl of PG_SCHEMA_STATEMENTS) {
      await libsqlClient.execute(ddl.replace(/\bBIGINT\b/g, 'INTEGER'));
    }
    try {
      await libsqlClient.execute(
        "ALTER TABLE users ADD COLUMN last_backup_at TEXT NOT NULL DEFAULT ''"
      );
    } catch {
      // Column already exists
    }
    try {
      await libsqlClient.execute(
        "ALTER TABLE users ADD COLUMN trial_ends_at TEXT NOT NULL DEFAULT ''"
      );
    } catch {
      // Column already exists
    }
    activeEngine = 'libsql';
    await hydrateLocalFromLibsql(sqlite, libsqlClient);
    return activeEngine;
  }

  activeEngine = 'sqlite';
  return activeEngine;
}

async function hydrateLocalFromPostgres(sqlite: DatabaseSync, pool: Pool): Promise<void> {
  const remoteUsers = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
  const remoteCount = Number(remoteUsers.rows[0]?.cnt || 0);
  const localCount = Number(
    (sqlite.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt || 0
  );

  if (remoteCount === 0 && localCount > 0) {
    await pushLocalToPostgres(sqlite, pool);
    return;
  }

  if (remoteCount > 0) {
    const fetched = new Map<string, Record<string, unknown>[]>();
    for (const spec of TABLE_SPECS) {
      const res = await pool.query(`SELECT ${spec.cols.join(', ')} FROM ${spec.name}`);
      fetched.set(spec.name, res.rows);
    }
    replaceLocalTables(sqlite, fetched);
  }
}

async function hydrateLocalFromLibsql(sqlite: DatabaseSync, client: LibsqlClient): Promise<void> {
  const remoteUsers = await client.execute('SELECT COUNT(*) AS cnt FROM users');
  const remoteCount = Number(remoteUsers.rows[0]?.cnt || 0);
  const localCount = Number(
    (sqlite.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt || 0
  );

  if (remoteCount === 0 && localCount > 0) {
    await pushLocalToLibsql(sqlite, client);
    return;
  }

  if (remoteCount > 0) {
    const fetched = new Map<string, Record<string, unknown>[]>();
    for (const spec of TABLE_SPECS) {
      const res = await client.execute(`SELECT ${spec.cols.join(', ')} FROM ${spec.name}`);
      fetched.set(
        spec.name,
        res.rows.map((row) => {
          const obj: Record<string, unknown> = {};
          for (const c of spec.cols) {
            obj[c] = (row as Record<string, unknown>)[c];
          }
          return obj;
        })
      );
    }
    replaceLocalTables(sqlite, fetched);
  }
}

function replaceLocalTables(
  sqlite: DatabaseSync,
  fetched: Map<string, Record<string, unknown>[]>
): void {
  sqlite.exec('PRAGMA foreign_keys = OFF;');
  sqlite.exec('BEGIN IMMEDIATE;');
  try {
    for (const spec of [...TABLE_SPECS].reverse()) {
      sqlite.exec(`DELETE FROM ${spec.name};`);
    }
    for (const spec of TABLE_SPECS) {
      const rows = fetched.get(spec.name) || [];
      if (rows.length === 0) continue;
      const placeholders = spec.cols.map(() => '?').join(', ');
      const stmt = sqlite.prepare(
        `INSERT OR REPLACE INTO ${spec.name} (${spec.cols.join(', ')}) VALUES (${placeholders})`
      );
      for (const row of rows) {
        const values = spec.cols.map((c) => {
          const v = row[c];
          if (v === undefined || v === null) return null;
          if (typeof v === 'boolean') return v ? 1 : 0;
          return v as string | number;
        });
        stmt.run(...values);
      }
    }
    sqlite.exec('COMMIT;');
  } catch (err) {
    sqlite.exec('ROLLBACK;');
    throw err;
  } finally {
    sqlite.exec('PRAGMA foreign_keys = ON;');
  }
}

async function pushLocalToPostgres(sqlite: DatabaseSync, pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const spec of [...TABLE_SPECS].reverse()) {
      await client.query(`DELETE FROM ${spec.name}`);
    }
    for (const spec of TABLE_SPECS) {
      const rows = sqlite
        .prepare(`SELECT ${spec.cols.join(', ')} FROM ${spec.name}`)
        .all() as Record<string, unknown>[];
      const placeholders = spec.cols.map((_, idx) => `$${idx + 1}`).join(', ');
      const sql = `INSERT INTO ${spec.name} (${spec.cols.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        const values = spec.cols.map((c) => row[c] ?? null);
        await client.query(sql, values);
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function pushLocalToLibsql(sqlite: DatabaseSync, client: LibsqlClient): Promise<void> {
  const tx = await client.transaction('write');
  try {
    for (const spec of [...TABLE_SPECS].reverse()) {
      await tx.execute(`DELETE FROM ${spec.name}`);
    }
    for (const spec of TABLE_SPECS) {
      const rows = sqlite
        .prepare(`SELECT ${spec.cols.join(', ')} FROM ${spec.name}`)
        .all() as Record<string, unknown>[];
      const placeholders = spec.cols.map(() => '?').join(', ');
      const sql = `INSERT INTO ${spec.name} (${spec.cols.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        const values = spec.cols.map((c) => (row[c] ?? null) as string | number | null);
        await tx.execute({ sql, args: values });
      }
    }
    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

let activeDrainPromise: Promise<void> | null = null;

export function scheduleCloudSync(): void {
  if (activeEngine === 'sqlite' || !localDbRef) return;
  syncPending = true;
  if (!syncRunning) {
    activeDrainPromise = drainCloudSync();
  }
}

export async function flushCloudSync(): Promise<void> {
  if (activeEngine === 'sqlite' || !localDbRef) return;
  if (activeDrainPromise) {
    await activeDrainPromise;
  } else if (syncPending) {
    activeDrainPromise = drainCloudSync();
    await activeDrainPromise;
  }
}

async function drainCloudSync(): Promise<void> {
  if (!localDbRef || activeEngine === 'sqlite') return;
  syncRunning = true;
  try {
    while (syncPending) {
      syncPending = false;
      if (activeEngine === 'postgres' && pgPool) {
        await pushLocalToPostgres(localDbRef, pgPool);
      } else if (activeEngine === 'libsql' && libsqlClient) {
        await pushLocalToLibsql(localDbRef, libsqlClient);
      }
    }
  } catch (err) {
    console.error('Cloud database sync error:', err instanceof Error ? err.message : String(err));
  } finally {
    syncRunning = false;
    activeDrainPromise = null;
  }
}

export async function refreshCloudSync(): Promise<void> {
  if (!localDbRef || activeEngine === 'sqlite') return;
  await flushCloudSync();
  if (activeEngine === 'postgres' && pgPool) {
    await hydrateLocalFromPostgres(localDbRef, pgPool);
  } else if (activeEngine === 'libsql' && libsqlClient) {
    await hydrateLocalFromLibsql(localDbRef, libsqlClient);
  }
}


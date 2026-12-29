import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from '@neondatabase/serverless';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendDir, '..');
const sqlitePath = path.join(backendDir, 'data', 'krishisetu.db');

function loadEnvIfNeeded() {
  if (process.env.DATABASE_URL || process.env.POSTGRES_URL) return;
  const candidates = [
    path.join(repoRoot, '.env.local'),
    path.join(repoRoot, '.env'),
    path.join(backendDir, '.env.local'),
    path.join(backendDir, '.env')
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function toSqliteValue(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
}

function ensureSqliteSchema(sq) {
  sq.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT DEFAULT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      locality TEXT NOT NULL,
      rtc_parcel TEXT DEFAULT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      farmer_id TEXT NOT NULL,
      farmer_name TEXT NOT NULL,
      farmer_locality TEXT NOT NULL,
      farmer_verified INTEGER NOT NULL DEFAULT 1,
      crop_name TEXT NOT NULL,
      category TEXT NOT NULL,
      price_per_unit REAL NOT NULL,
      unit TEXT NOT NULL,
      stock_quantity INTEGER NOT NULL,
      min_order_qty INTEGER NOT NULL DEFAULT 5,
      harvest_date TEXT NOT NULL,
      produce_type TEXT NOT NULL,
      image_url TEXT NOT NULL,
      description TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      delivery_available INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_address TEXT NOT NULL,
      product_id TEXT DEFAULT NULL,
      seller_id TEXT DEFAULT NULL,
      buyer_id TEXT DEFAULT NULL,
      buyer_email TEXT DEFAULT NULL,
      crop_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit TEXT NOT NULL,
      total_price REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      order_date TEXT NOT NULL,
      fulfillment TEXT NOT NULL,
      confirmed_at TEXT DEFAULT NULL,
      dispatched_at TEXT DEFAULT NULL,
      delivered_at TEXT DEFAULT NULL,
      cancellation_reason TEXT DEFAULT NULL,
      cancelled_by TEXT DEFAULT NULL,
      cancelled_at TEXT DEFAULT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cod',
      payment_status TEXT NOT NULL DEFAULT 'pending',
      razorpay_order_id TEXT DEFAULT NULL,
      razorpay_payment_id TEXT DEFAULT NULL,
      refund_id TEXT DEFAULT NULL,
      refund_status TEXT DEFAULT NULL,
      refund_amount REAL DEFAULT NULL,
      refunded_at TEXT DEFAULT NULL,
      refund_email_sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT UNIQUE NOT NULL,
      product_id TEXT DEFAULT NULL,
      farmer_id TEXT DEFAULT NULL,
      buyer_id TEXT DEFAULT NULL,
      buyer_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS market_benchmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_name TEXT UNIQUE NOT NULL,
      current_avg_price REAL NOT NULL,
      unit TEXT NOT NULL,
      weekly_trend_percent REAL NOT NULL,
      demand_status TEXT NOT NULL,
      top_region TEXT NOT NULL
    );
  `);

  const addMissingCols = (table, cols) => {
    const existing = new Set(sq.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [col, def] of cols) {
      if (!existing.has(col)) {
        sq.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
      }
    }
  };

  addMissingCols('users', [['phone', 'TEXT DEFAULT NULL']]);
  addMissingCols('products', [['min_order_qty', 'INTEGER NOT NULL DEFAULT 5']]);
  addMissingCols('orders', [
    ['seller_id', 'TEXT DEFAULT NULL'],
    ['buyer_id', 'TEXT DEFAULT NULL'],
    ['buyer_email', 'TEXT DEFAULT NULL'],
    ['confirmed_at', 'TEXT DEFAULT NULL'],
    ['dispatched_at', 'TEXT DEFAULT NULL'],
    ['delivered_at', 'TEXT DEFAULT NULL'],
    ['cancellation_reason', 'TEXT DEFAULT NULL'],
    ['cancelled_by', 'TEXT DEFAULT NULL'],
    ['cancelled_at', 'TEXT DEFAULT NULL'],
    ['payment_method', "TEXT NOT NULL DEFAULT 'cod'"],
    ['payment_status', "TEXT NOT NULL DEFAULT 'pending'"],
    ['razorpay_order_id', 'TEXT DEFAULT NULL'],
    ['razorpay_payment_id', 'TEXT DEFAULT NULL'],
    ['refund_id', 'TEXT DEFAULT NULL'],
    ['refund_status', 'TEXT DEFAULT NULL'],
    ['refund_amount', 'REAL DEFAULT NULL'],
    ['refunded_at', 'TEXT DEFAULT NULL'],
    ['refund_email_sent', 'INTEGER NOT NULL DEFAULT 0']
  ]);
}

const TABLE_SPECS = [
  {
    name: 'app_meta',
    columns: ['key', 'value']
  },
  {
    name: 'users',
    columns: ['id', 'name', 'email', 'phone', 'password_hash', 'role', 'locality', 'rtc_parcel', 'verified', 'created_at']
  },
  {
    name: 'products',
    columns: [
      'id', 'farmer_id', 'farmer_name', 'farmer_locality', 'farmer_verified',
      'crop_name', 'category', 'price_per_unit', 'unit', 'stock_quantity', 'min_order_qty',
      'harvest_date', 'produce_type', 'image_url', 'description', 'pickup_location',
      'delivery_available', 'created_at'
    ]
  },
  {
    name: 'orders',
    columns: [
      'order_id', 'customer_name', 'customer_phone', 'customer_address',
      'product_id', 'seller_id', 'buyer_id', 'buyer_email',
      'crop_name', 'quantity', 'unit', 'total_price', 'status', 'order_date', 'fulfillment',
      'confirmed_at', 'dispatched_at', 'delivered_at',
      'cancellation_reason', 'cancelled_by', 'cancelled_at',
      'payment_method', 'payment_status', 'razorpay_order_id', 'razorpay_payment_id',
      'refund_id', 'refund_status', 'refund_amount', 'refunded_at', 'refund_email_sent', 'created_at'
    ]
  },
  {
    name: 'reviews',
    columns: ['id', 'order_id', 'product_id', 'farmer_id', 'buyer_id', 'buyer_name', 'rating', 'comment', 'created_at']
  },
  {
    name: 'market_benchmarks',
    columns: ['id', 'crop_name', 'current_avg_price', 'unit', 'weekly_trend_percent', 'demand_status', 'top_region']
  },
  {
    name: 'otp_codes',
    columns: ['id', 'identifier', 'purpose', 'code_hash', 'attempts', 'expires_at', 'consumed', 'created_at_ms']
  }
];

async function syncOnce(pool) {
  const snapshots = {};
  for (const spec of TABLE_SPECS) {
    const res = await pool.query(`SELECT ${spec.columns.join(', ')} FROM ${spec.name}`);
    snapshots[spec.name] = res.rows;
  }

  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  const sq = new DatabaseSync(sqlitePath);
  try {
    ensureSqliteSchema(sq);
    sq.exec('BEGIN IMMEDIATE');
    try {
      for (const spec of TABLE_SPECS) {
        sq.exec(`DELETE FROM ${spec.name}`);
        const placeholders = spec.columns.map(() => '?').join(', ');
        const stmt = sq.prepare(
          `INSERT INTO ${spec.name} (${spec.columns.join(', ')}) VALUES (${placeholders})`
        );
        for (const row of snapshots[spec.name]) {
          stmt.run(...spec.columns.map((col) => toSqliteValue(row[col])));
        }
      }
      sq.exec('COMMIT');
    } catch (err) {
      sq.exec('ROLLBACK');
      throw err;
    }

    // Compact WAL into krishisetu.db itself so any SQLite viewer sees full data in one file
    sq.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  } finally {
    sq.close();
  }

  const counts = Object.fromEntries(TABLE_SPECS.map((s) => [s.name, snapshots[s.name].length]));
  const timestamp = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });
  console.log(`[${timestamp}] Synced Neon -> ${sqlitePath}`, counts);
}

async function main() {
  loadEnvIfNeeded();
  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connStr) {
    console.error('Missing DATABASE_URL. Run: vercel env pull .env.local --environment=production');
    process.exit(1);
  }

  const watchMode = process.argv.includes('--watch');
  const intervalMs = Math.max(5000, Number(process.env.BACKUP_INTERVAL_MS || 10000));
  const pool = new Pool({ connectionString: connStr });

  try {
    await syncOnce(pool);
    if (watchMode) {
      console.log(`Watching Neon PostgreSQL every ${intervalMs / 1000}s for SQLite backup updates (Ctrl+C to stop)...`);
      setInterval(() => {
        syncOnce(pool).catch((err) => console.error('Backup sync error:', err.message));
      }, intervalMs);
    } else {
      await pool.end();
    }
  } catch (err) {
    console.error('Failed to sync Neon to SQLite:', err.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

main();

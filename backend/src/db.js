import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { SEED_USERS, SEED_PRODUCTS } from './data/seedCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '../data');

let driverType = null; // 'postgres' | 'sqlite'
let sqliteDb = null;
let pgPool = null;
let initPromise = null;

function resolveConnectionString() {
  if (process.env.DB_PATH === ':memory:') {
    return null;
  }
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
}

function getDriver() {
  if (driverType) {
    return { driverType, sqliteDb, pgPool };
  }

  const pgUrl = resolveConnectionString();
  if (pgUrl) {
    driverType = 'postgres';
    pgPool = new Pool({ connectionString: pgUrl });
    return { driverType, sqliteDb: null, pgPool };
  }

  const defaultDbPath = process.env.VERCEL
    ? '/tmp/krishisetu.db'
    : path.join(dataDir, 'krishisetu.db');
  const dbPath = process.env.DB_PATH || defaultDbPath;

  if (dbPath !== ':memory:') {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  driverType = 'sqlite';
  sqliteDb = new DatabaseSync(dbPath);
  return { driverType, sqliteDb, pgPool: null };
}

/**
 * Converts positional '?' SQLite placeholders into '$1, $2, ...' for Postgres.
 */
function toPgPlaceholders(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export function isPostgres() {
  return getDriver().driverType === 'postgres';
}

export async function dbGet(sql, params = []) {
  const { driverType: mode, sqliteDb: sq, pgPool: pg } = getDriver();
  if (mode === 'postgres') {
    const result = await pg.query(toPgPlaceholders(sql), params);
    return result.rows[0] || null;
  }
  return sq.prepare(sql).get(...params) || null;
}

export async function dbAll(sql, params = []) {
  const { driverType: mode, sqliteDb: sq, pgPool: pg } = getDriver();
  if (mode === 'postgres') {
    const result = await pg.query(toPgPlaceholders(sql), params);
    return result.rows;
  }
  return sq.prepare(sql).all(...params);
}

export async function dbRun(sql, params = []) {
  const { driverType: mode, sqliteDb: sq, pgPool: pg } = getDriver();
  if (mode === 'postgres') {
    const result = await pg.query(toPgPlaceholders(sql), params);
    return { changes: result.rowCount || 0 };
  }
  const res = sq.prepare(sql).run(...params);
  return { changes: Number(res.changes || 0) };
}

export async function withTransaction(work) {
  const { driverType: mode, sqliteDb: sq, pgPool: pg } = getDriver();

  if (mode === 'postgres') {
    const client = await pg.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        get: async (sql, params = []) => {
          const r = await client.query(toPgPlaceholders(sql), params);
          return r.rows[0] || null;
        },
        all: async (sql, params = []) => {
          const r = await client.query(toPgPlaceholders(sql), params);
          return r.rows;
        },
        run: async (sql, params = []) => {
          const r = await client.query(toPgPlaceholders(sql), params);
          return { changes: r.rowCount || 0 };
        }
      };
      const value = await work(tx);
      await client.query('COMMIT');
      return value;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  sq.exec('BEGIN TRANSACTION');
  try {
    const tx = {
      get: async (sql, params = []) => sq.prepare(sql).get(...params) || null,
      all: async (sql, params = []) => sq.prepare(sql).all(...params),
      run: async (sql, params = []) => {
        const r = sq.prepare(sql).run(...params);
        return { changes: Number(r.changes || 0) };
      }
    };
    const value = await work(tx);
    sq.exec('COMMIT');
    return value;
  } catch (err) {
    try {
      sq.exec('ROLLBACK');
    } catch {
      // already rolled back
    }
    throw err;
  }
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

async function initPostgresSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT DEFAULT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('consumer', 'farmer', 'admin')),
      locality TEXT NOT NULL,
      rtc_parcel TEXT DEFAULT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('login', 'signup', 'reset')),
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at BIGINT NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at_ms BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      farmer_id TEXT NOT NULL,
      farmer_name TEXT NOT NULL,
      farmer_locality TEXT NOT NULL,
      farmer_verified INTEGER NOT NULL DEFAULT 1,
      crop_name TEXT NOT NULL,
      category TEXT NOT NULL,
      price_per_unit DOUBLE PRECISION NOT NULL,
      unit TEXT NOT NULL,
      stock_quantity INTEGER NOT NULL,
      min_order_qty INTEGER NOT NULL DEFAULT 5,
      harvest_date TEXT NOT NULL,
      produce_type TEXT NOT NULL CHECK(produce_type IN ('organic', 'conventional')),
      image_url TEXT NOT NULL,
      description TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      delivery_available INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
      total_price DOUBLE PRECISION NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'out_for_delivery', 'completed', 'cancelled')),
      order_date TEXT NOT NULL,
      fulfillment TEXT NOT NULL CHECK(fulfillment IN ('delivery', 'pickup')),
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
      refund_amount DOUBLE PRECISION DEFAULT NULL,
      refunded_at TEXT DEFAULT NULL,
      refund_email_sent INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT UNIQUE NOT NULL,
      product_id TEXT DEFAULT NULL,
      farmer_id TEXT DEFAULT NULL,
      buyer_id TEXT DEFAULT NULL,
      buyer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS market_benchmarks (
      id SERIAL PRIMARY KEY,
      crop_name TEXT UNIQUE NOT NULL,
      current_avg_price DOUBLE PRECISION NOT NULL,
      unit TEXT NOT NULL,
      weekly_trend_percent DOUBLE PRECISION NOT NULL,
      demand_status TEXT NOT NULL,
      top_region TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_farmer_id ON products (farmer_id);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products (category);
    CREATE INDEX IF NOT EXISTS idx_orders_seller_id ON orders (seller_id);
    CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON orders (buyer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_buyer_email ON orders (buyer_email);
    CREATE INDEX IF NOT EXISTS idx_reviews_product_id ON reviews (product_id);
    CREATE INDEX IF NOT EXISTS idx_otp_identifier_purpose ON otp_codes (identifier, purpose);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT NULL;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS min_order_qty INTEGER NOT NULL DEFAULT 5;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cod';
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_id TEXT DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_status TEXT DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_amount DOUBLE PRECISION DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_at TEXT DEFAULT NULL;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_email_sent INTEGER NOT NULL DEFAULT 0;
  `);
}

function initSqliteSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT DEFAULT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('consumer', 'farmer', 'admin')),
      locality TEXT NOT NULL,
      rtc_parcel TEXT DEFAULT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('login', 'signup', 'reset')),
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
      produce_type TEXT NOT NULL CHECK(produce_type IN ('organic', 'conventional')),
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
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'out_for_delivery', 'completed', 'cancelled')),
      order_date TEXT NOT NULL,
      fulfillment TEXT NOT NULL CHECK(fulfillment IN ('delivery', 'pickup')),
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
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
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

  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('phone')) {
    db.exec('ALTER TABLE users ADD COLUMN phone TEXT DEFAULT NULL;');
  }

  const productCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
  if (!productCols.includes('min_order_qty')) {
    db.exec('ALTER TABLE products ADD COLUMN min_order_qty INTEGER NOT NULL DEFAULT 5;');
  }

  const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  for (const col of [
    'seller_id',
    'buyer_id',
    'buyer_email',
    'confirmed_at',
    'dispatched_at',
    'delivered_at',
    'cancellation_reason',
    'cancelled_by',
    'cancelled_at',
    'razorpay_order_id',
    'razorpay_payment_id',
    'refund_id',
    'refund_status',
    'refunded_at'
  ]) {
    if (!orderCols.includes(col)) {
      db.exec(`ALTER TABLE orders ADD COLUMN ${col} TEXT DEFAULT NULL;`);
    }
  }
  if (!orderCols.includes('refund_amount')) {
    db.exec('ALTER TABLE orders ADD COLUMN refund_amount REAL DEFAULT NULL;');
  }
  if (!orderCols.includes('refund_email_sent')) {
    db.exec('ALTER TABLE orders ADD COLUMN refund_email_sent INTEGER NOT NULL DEFAULT 0;');
  }
  if (!orderCols.includes('payment_method')) {
    db.exec("ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cod';");
  }
  if (!orderCols.includes('payment_status')) {
    db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'pending';");
  }

  const ordersTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'")
    .get()?.sql;
  if (ordersTableSql && (!ordersTableSql.includes("'cancelled'") || !ordersTableSql.includes("'out_for_delivery'"))) {
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE orders_v3 (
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
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'out_for_delivery', 'completed', 'cancelled')),
        order_date TEXT NOT NULL,
        fulfillment TEXT NOT NULL CHECK(fulfillment IN ('delivery', 'pickup')),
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
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO orders_v3 (
        order_id, customer_name, customer_phone, customer_address,
        product_id, seller_id, buyer_id, buyer_email,
        crop_name, quantity, unit, total_price, status, order_date, fulfillment,
        confirmed_at, dispatched_at, delivered_at,
        cancellation_reason, cancelled_by, cancelled_at, created_at
      )
      SELECT
        order_id, customer_name, customer_phone, customer_address,
        product_id, seller_id, buyer_id, buyer_email,
        crop_name, quantity, unit, total_price, status, order_date, fulfillment,
        confirmed_at, dispatched_at, delivered_at,
        cancellation_reason, cancelled_by, cancelled_at, created_at
      FROM orders;
      DROP TABLE orders;
      ALTER TABLE orders_v3 RENAME TO orders;
      COMMIT;
    `);
  }
}

async function seedInitialData() {
  const seedFlag = await dbGet("SELECT value FROM app_meta WHERE key = 'seed_catalog_v2'");

  if (!seedFlag) {
    const demoPassHash = bcrypt.hashSync('krishi123', 10);

    for (const u of SEED_USERS) {
      await dbRun(
        `INSERT INTO users (id, name, email, password_hash, role, locality, rtc_parcel, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.name, u.email, demoPassHash, u.role, u.locality, u.rtcParcel, 1]
      );
    }

    for (const p of SEED_PRODUCTS) {
      await dbRun(
        `INSERT INTO products (
          id, farmer_id, farmer_name, farmer_locality, farmer_verified,
          crop_name, category, price_per_unit, unit, stock_quantity,
          harvest_date, produce_type, image_url, description, pickup_location, delivery_available
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.farmerId,
          p.farmerName,
          p.farmerLocality,
          p.farmerVerified,
          p.cropName,
          p.category,
          p.pricePerUnit,
          p.unit,
          p.stockQuantity,
          p.harvestDate,
          p.produceType,
          p.imageUrl,
          p.description,
          p.pickupLocation,
          p.deliveryAvailable
        ]
      );
    }

    await dbRun(
      `INSERT INTO app_meta (key, value) VALUES ('seed_catalog_v2', '1')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`
    );
  }

  const imageSyncFlag = await dbGet("SELECT value FROM app_meta WHERE key = 'seed_images_v3'");
  if (!imageSyncFlag) {
    for (const p of SEED_PRODUCTS) {
      await dbRun('UPDATE products SET image_url = ? WHERE id = ?', [p.imageUrl, p.id]);
    }
    await dbRun(
      `INSERT INTO app_meta (key, value) VALUES ('seed_images_v3', '1')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`
    );
  }

  const orderCountRow = await dbGet('SELECT COUNT(*) AS count FROM orders');
  if (Number(orderCountRow?.count || 0) === 0) {
    const seedOrders = [
      [
        'ORD-KA-9401', 'Ananya Nair', '+91 98860 12345',
        'Flat 402, Green Glen Layout, Bellandur, Bengaluru, Karnataka',
        'prod-1', 'farm-101', 'user-consumer-1', 'ananya@bengaluru.in',
        'Kolar Hybrid Tomato', 15, 'kg', 480, 'pending', 'Today, 07:15 PM', 'delivery'
      ],
      [
        'ORD-KA-9388', 'Vikram Joshi', '+91 94481 67890',
        'Direct Farm Gate Collection, Kolar Hub',
        'prod-6', 'farm-101', null, null,
        'Green Crunch Capsicum', 10, 'kg', 520, 'confirmed', 'Today, 05:40 PM', 'pickup'
      ],
      [
        'ORD-KA-9214', 'Deepika Kamath', '+91 80234 56789',
        '15th Cross, Malleshwaram, Bengaluru, Karnataka',
        'prod-2', 'farm-102', null, null,
        'Organic Bellary Red Onion', 25, 'kg', 1150, 'completed', 'Yesterday, 02:10 PM', 'delivery'
      ]
    ];

    for (const row of seedOrders) {
      await dbRun(
        `INSERT INTO orders (
          order_id, customer_name, customer_phone, customer_address,
          product_id, seller_id, buyer_id, buyer_email,
          crop_name, quantity, unit, total_price, status, order_date, fulfillment
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (order_id) DO NOTHING`,
        row
      );
    }
  }

  const benchmarkCountRow = await dbGet('SELECT COUNT(*) AS count FROM market_benchmarks');
  if (Number(benchmarkCountRow?.count || 0) === 0) {
    const benchmarks = [
      ['Tomato', 33.1, 'kg', -8.4, 'Surplus', 'Kolar & Chintamani'],
      ['Onion', 46.7, 'kg', 11.2, 'High', 'Hubballi & Bagalkote'],
      ['Rice', 58.5, 'kg', 2.1, 'Moderate', 'Dharwad & Gangavathi'],
      ['Potato', 26.5, 'kg', -3.0, 'Moderate', 'Hassan APMC'],
      ['Byadagi Chilli', 195.0, 'kg', 14.6, 'High', 'Byadagi Mandi']
    ];

    for (const row of benchmarks) {
      await dbRun(
        `INSERT INTO market_benchmarks (crop_name, current_avg_price, unit, weekly_trend_percent, demand_status, top_region)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (crop_name) DO NOTHING`,
        row
      );
    }
  }

  const reviewCountRow = await dbGet('SELECT COUNT(*) AS count FROM reviews');
  if (Number(reviewCountRow?.count || 0) === 0) {
    await dbRun(
      `INSERT INTO reviews (id, order_id, product_id, farmer_id, buyer_id, buyer_name, rating, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
      [
        'rev-seed-1',
        'ORD-KA-9214',
        'prod-2',
        'farm-102',
        null,
        'Deepika Kamath',
        5,
        'Sun-cured organic red onions arrived super fresh directly from Hunsur.'
      ]
    );
  }
}

export async function initializeDatabase() {
  if (!initPromise) {
    initPromise = (async () => {
      const { driverType: mode, sqliteDb: sq, pgPool: pg } = getDriver();
      if (mode === 'postgres') {
        await initPostgresSchema(pg);
      } else {
        initSqliteSchema(sq);
      }
      await seedInitialData();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function ensureDatabaseInitialized() {
  return initializeDatabase();
}

export const PLATFORM_MIN_ORDER_QTY = 5;

export function getEffectiveMinOrderQty(stockQuantity, minOrderQty = PLATFORM_MIN_ORDER_QTY) {
  const baseMin = Math.max(PLATFORM_MIN_ORDER_QTY, Math.round(Number(minOrderQty || PLATFORM_MIN_ORDER_QTY)));
  const stock = Math.max(0, Number(stockQuantity || 0));
  return stock > 0 ? Math.min(stock, baseMin) : baseMin;
}

export function mapProductRow(row, reviewStats = null, recentReviews = []) {
  return {
    id: row.id,
    farmerId: row.farmer_id,
    farmerName: row.farmer_name,
    farmerLocality: row.farmer_locality,
    farmerVerified: Boolean(row.farmer_verified),
    cropName: row.crop_name,
    category: row.category,
    pricePerUnit: Number(row.price_per_unit),
    unit: row.unit,
    stockQuantity: Number(row.stock_quantity),
    minOrderQty: Math.max(PLATFORM_MIN_ORDER_QTY, Number(row.min_order_qty || PLATFORM_MIN_ORDER_QTY)),
    harvestDate: row.harvest_date,
    produceType: row.produce_type,
    imageUrl: row.image_url,
    description: row.description,
    pickupLocation: row.pickup_location,
    deliveryAvailable: Boolean(row.delivery_available),
    avgRating: reviewStats ? Number(reviewStats.avg_rating) : null,
    reviewCount: reviewStats ? Number(reviewStats.review_count) : 0,
    recentReviews
  };
}

export async function fetchProductsWithRatings(
  whereClause = '',
  params = [],
  orderBy = 'created_at DESC'
) {
  const rows = await dbAll(
    `SELECT * FROM products ${whereClause} ORDER BY ${orderBy}`,
    params
  );
  const statsSql = isPostgres()
    ? `SELECT product_id, ROUND(AVG(rating)::numeric, 1) AS avg_rating, COUNT(*) AS review_count
       FROM reviews
       WHERE product_id IS NOT NULL
       GROUP BY product_id`
    : `SELECT product_id, ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS review_count
       FROM reviews
       WHERE product_id IS NOT NULL
       GROUP BY product_id`;
  const statsRows = await dbAll(statsSql);
  const statsMap = new Map(statsRows.map((s) => [s.product_id, s]));

  const reviewRows = await dbAll(
    `SELECT id, order_id, product_id, buyer_name, rating, comment, created_at
     FROM reviews
     WHERE product_id IS NOT NULL
     ORDER BY created_at DESC`
  );
  const reviewsByProd = new Map();
  for (const rev of reviewRows) {
    if (!reviewsByProd.has(rev.product_id)) reviewsByProd.set(rev.product_id, []);
    const list = reviewsByProd.get(rev.product_id);
    if (list.length < 5) {
      list.push({
        id: rev.id,
        buyerName: rev.buyer_name,
        rating: Number(rev.rating),
        comment: rev.comment,
        createdAt: rev.created_at instanceof Date ? rev.created_at.toISOString() : rev.created_at
      });
    }
  }

  return rows.map((row) =>
    mapProductRow(row, statsMap.get(row.id) || null, reviewsByProd.get(row.id) || [])
  );
}

export async function fetchAllOrders() {
  const rows = await dbAll(
    `SELECT o.*, r.rating AS review_rating, r.comment AS review_comment, r.created_at AS reviewed_at
     FROM orders o
     LEFT JOIN reviews r ON r.order_id = o.order_id
     ORDER BY o.created_at DESC`
  );
  return rows.map(mapOrderRow);
}

export async function fetchOrderById(orderId) {
  const row = await dbGet(
    `SELECT o.*, r.rating AS review_rating, r.comment AS review_comment, r.created_at AS reviewed_at
     FROM orders o
     LEFT JOIN reviews r ON r.order_id = o.order_id
     WHERE o.order_id = ?`,
    [orderId]
  );
  return row ? mapOrderRow(row) : null;
}

export function mapOrderRow(row) {
  return {
    orderId: row.order_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerAddress: row.customer_address,
    productId: row.product_id,
    sellerId: row.seller_id,
    buyerId: row.buyer_id,
    buyerEmail: row.buyer_email,
    cropName: row.crop_name,
    quantity: Number(row.quantity),
    unit: row.unit,
    totalPrice: Number(row.total_price),
    status: row.status,
    orderDate: row.order_date,
    fulfillment: row.fulfillment,
    confirmedAt: row.confirmed_at || null,
    dispatchedAt: row.dispatched_at || null,
    deliveredAt: row.delivered_at || null,
    cancellationReason: row.cancellation_reason || null,
    cancelledBy: row.cancelled_by || null,
    cancelledAt: row.cancelled_at || null,
    paymentMethod: row.payment_method || 'cod',
    paymentStatus: row.payment_status || 'pending',
    razorpayOrderId: row.razorpay_order_id || null,
    razorpayPaymentId: row.razorpay_payment_id || null,
    refundId: row.refund_id || null,
    refundStatus: row.refund_status || null,
    refundAmount: row.refund_amount !== null && row.refund_amount !== undefined ? Number(row.refund_amount) : null,
    refundedAt: row.refunded_at || null,
    review: row.review_rating
      ? {
          rating: Number(row.review_rating),
          comment: row.review_comment || '',
          createdAt: row.reviewed_at instanceof Date ? row.reviewed_at.toISOString() : (row.reviewed_at || null)
        }
      : null
  };
}

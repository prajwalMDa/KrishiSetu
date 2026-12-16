import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { SEED_USERS, SEED_PRODUCTS } from './data/seedCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '../data');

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

export const db = new DatabaseSync(dbPath);

/**
 * Initialize SQLite schema and seed realistic Karnataka APMC baseline data if empty.
 */
export function initializeDatabase() {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('consumer', 'farmer', 'admin')),
      locality TEXT NOT NULL,
      rtc_parcel TEXT DEFAULT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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

  // Safe migration for existing SQLite databases created before seller_id/buyer_id
  const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  if (!orderCols.includes('seller_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN seller_id TEXT DEFAULT NULL;');
    db.exec(`
      UPDATE orders
      SET seller_id = (SELECT farmer_id FROM products WHERE products.id = orders.product_id)
      WHERE seller_id IS NULL AND product_id IS NOT NULL;
    `);
  }
  if (!orderCols.includes('buyer_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN buyer_id TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('buyer_email')) {
    db.exec('ALTER TABLE orders ADD COLUMN buyer_email TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('cancellation_reason')) {
    db.exec('ALTER TABLE orders ADD COLUMN cancellation_reason TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('cancelled_by')) {
    db.exec('ALTER TABLE orders ADD COLUMN cancelled_by TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('cancelled_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN cancelled_at TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('confirmed_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN confirmed_at TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('dispatched_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN dispatched_at TEXT DEFAULT NULL;');
  }
  if (!orderCols.includes('delivered_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN delivered_at TEXT DEFAULT NULL;');
  }

  // Migrate CHECK constraint to allow both 'cancelled' and 'out_for_delivery'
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

  seedInitialData();
  migrateLegacyFarmerNames();
}

function migrateLegacyFarmerNames() {
  const userReplacements = [
    ['Basavaraj Bommai Gowda', 'Raghavendra Kulkarni', 'basavaraj@kolar.in', 'raghavendra@kolar.in'],
    ['Ananya Sharma', 'Ananya Nair', 'ananya@bengaluru.in', 'ananya@bengaluru.in']
  ];
  for (const [oldName, newName, oldEmail, newEmail] of userReplacements) {
    db.prepare('UPDATE users SET name = ?, email = ? WHERE name = ? OR email = ?').run(
      newName,
      newEmail,
      oldName,
      oldEmail
    );
  }

  const productFarmerReplacements = [
    ['Basavaraj Bommai Gowda', 'Raghavendra Kulkarni', 'Gowda Agro Yard, Srinivasapura Road, Kolar', 'Nandi Valley Agro Yard, Srinivasapura Road, Kolar'],
    ['Suresh Kumar Hegde', 'Mahesh Patil', 'Hegde Natural Farm, Bilikere Hub, Hunsur, Mysuru', 'Kabini Natural Farm, Bilikere Hub, Hunsur, Mysuru'],
    ['Manjunath Shettar', 'Sharanappa Desai', 'Shettar Agro Storage, Kelageri Road, Dharwad', 'Malaprabha Agro Storage, Kelageri Road, Dharwad'],
    ['Chennappa Gouda', 'Nagaraju Acharya', 'Gouda Orchards, NH 44, Devanahalli', 'Nandi Foothill Orchards, NH 44, Devanahalli'],
    ['Dr. Anand Murthy', 'Prakash Bhat', 'Murthy Greenhouses, Tirthahalli Road, Shivamogga', 'Sahyadri Greenhouses, Tirthahalli Road, Shivamogga']
  ];
  for (const [oldFarmer, newFarmer, oldPickup, newPickup] of productFarmerReplacements) {
    db.prepare('UPDATE products SET farmer_name = ? WHERE farmer_name = ?').run(newFarmer, oldFarmer);
    db.prepare('UPDATE products SET pickup_location = ? WHERE pickup_location = ?').run(newPickup, oldPickup);
  }

  const orderCustomerReplacements = [
    ['Ananya Sharma', 'Ananya Nair'],
    ['Karthik Rao', 'Vikram Joshi'],
    ['Pooja Hegde', 'Deepika Kamath']
  ];
  for (const [oldCust, newCust] of orderCustomerReplacements) {
    db.prepare('UPDATE orders SET customer_name = ? WHERE customer_name = ?').run(newCust, oldCust);
  }
}

function seedInitialData() {
  const seedFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'seed_catalog_v2'")
    .get();

  if (!seedFlag) {
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, password_hash, role, locality, rtc_parcel, verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const demoPassHash = bcrypt.hashSync('krishi123', 10);

    for (const u of SEED_USERS) {
      insertUser.run(u.id, u.name, u.email, demoPassHash, u.role, u.locality, u.rtcParcel, 1);
    }

    const insertProduct = db.prepare(`
      INSERT OR IGNORE INTO products (
        id, farmer_id, farmer_name, farmer_locality, farmer_verified,
        crop_name, category, price_per_unit, unit, stock_quantity,
        harvest_date, produce_type, image_url, description, pickup_location, delivery_available
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of SEED_PRODUCTS) {
      insertProduct.run(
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
      );
    }

    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seed_catalog_v2', '1')").run();
  }

  const orderCount = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
  if (orderCount === 0) {
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_id, customer_name, customer_phone, customer_address,
        product_id, seller_id, buyer_id, buyer_email,
        crop_name, quantity, unit, total_price, status, order_date, fulfillment
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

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
      insertOrder.run(...row);
    }
  }

  const benchmarkCount = db.prepare('SELECT COUNT(*) AS count FROM market_benchmarks').get().count;
  if (benchmarkCount === 0) {
    const insertBench = db.prepare(`
      INSERT INTO market_benchmarks (crop_name, current_avg_price, unit, weekly_trend_percent, demand_status, top_region)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const benchmarks = [
      ['Tomato', 33.1, 'kg', -8.4, 'Surplus', 'Kolar & Chintamani'],
      ['Onion', 46.7, 'kg', 11.2, 'High', 'Hubballi & Bagalkote'],
      ['Rice', 58.5, 'kg', 2.1, 'Moderate', 'Dharwad & Gangavathi'],
      ['Potato', 26.5, 'kg', -3.0, 'Moderate', 'Hassan APMC'],
      ['Byadagi Chilli', 195.0, 'kg', 14.6, 'High', 'Byadagi Mandi']
    ];

    for (const row of benchmarks) {
      insertBench.run(...row);
    }
  }

  const reviewCount = db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count;
  if (reviewCount === 0) {
    db.prepare(`
      INSERT OR IGNORE INTO reviews (id, order_id, product_id, farmer_id, buyer_id, buyer_name, rating, comment)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'rev-seed-1',
      'ORD-KA-9214',
      'prod-2',
      'farm-102',
      null,
      'Deepika Kamath',
      5,
      'Sun-cured organic red onions arrived super fresh directly from Hunsur.'
    );
  }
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
    pricePerUnit: row.price_per_unit,
    unit: row.unit,
    stockQuantity: row.stock_quantity,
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

export function fetchProductsWithRatings(whereClause = '', params = [], orderBy = 'created_at DESC') {
  const rows = db.prepare(`SELECT * FROM products ${whereClause} ORDER BY ${orderBy}`).all(...params);
  const statsRows = db
    .prepare(
      'SELECT product_id, ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS review_count FROM reviews WHERE product_id IS NOT NULL GROUP BY product_id'
    )
    .all();
  const statsMap = new Map(statsRows.map((s) => [s.product_id, s]));

  const reviewRows = db
    .prepare(
      'SELECT id, order_id, product_id, buyer_name, rating, comment, created_at FROM reviews WHERE product_id IS NOT NULL ORDER BY created_at DESC'
    )
    .all();
  const reviewsByProd = new Map();
  for (const rev of reviewRows) {
    if (!reviewsByProd.has(rev.product_id)) reviewsByProd.set(rev.product_id, []);
    const list = reviewsByProd.get(rev.product_id);
    if (list.length < 5) {
      list.push({
        id: rev.id,
        buyerName: rev.buyer_name,
        rating: rev.rating,
        comment: rev.comment,
        createdAt: rev.created_at
      });
    }
  }

  return rows.map((row) =>
    mapProductRow(row, statsMap.get(row.id) || null, reviewsByProd.get(row.id) || [])
  );
}

export function fetchAllOrders() {
  const rows = db
    .prepare(
      `SELECT o.*, r.rating AS review_rating, r.comment AS review_comment, r.created_at AS reviewed_at
       FROM orders o
       LEFT JOIN reviews r ON r.order_id = o.order_id
       ORDER BY o.created_at DESC`
    )
    .all();
  return rows.map(mapOrderRow);
}

export function fetchOrderById(orderId) {
  const row = db
    .prepare(
      `SELECT o.*, r.rating AS review_rating, r.comment AS review_comment, r.created_at AS reviewed_at
       FROM orders o
       LEFT JOIN reviews r ON r.order_id = o.order_id
       WHERE o.order_id = ?`
    )
    .get(orderId);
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
    quantity: row.quantity,
    unit: row.unit,
    totalPrice: row.total_price,
    status: row.status,
    orderDate: row.order_date,
    fulfillment: row.fulfillment,
    confirmedAt: row.confirmed_at || null,
    dispatchedAt: row.dispatched_at || null,
    deliveredAt: row.delivered_at || null,
    cancellationReason: row.cancellation_reason || null,
    cancelledBy: row.cancelled_by || null,
    cancelledAt: row.cancelled_at || null,
    review: row.review_rating
      ? {
          rating: row.review_rating,
          comment: row.review_comment || '',
          createdAt: row.reviewed_at || null
        }
      : null
  };
}

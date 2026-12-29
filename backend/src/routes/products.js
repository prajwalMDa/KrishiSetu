import express from 'express';
import {
  dbGet,
  dbRun,
  asyncRoute,
  mapProductRow,
  fetchProductsWithRatings,
  PLATFORM_MIN_ORDER_QTY
} from '../db.js';
import { optionalAuth } from '../middleware/auth.js';
import { broadcastMarketEvent } from '../services/wsHub.js';

const router = express.Router();

router.get('/', asyncRoute(async (req, res) => {
  const { search = '', category = 'All', produceType = 'All', maxPrice, sort = 'recommended' } = req.query;

  const conditions = [];
  const params = [];

  if (search) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    conditions.push('(LOWER(crop_name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(farmer_name) LIKE ? OR LOWER(farmer_locality) LIKE ?)');
    params.push(q, q, q, q);
  }

  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(String(category));
  }

  if (produceType && produceType !== 'All') {
    conditions.push('produce_type = ?');
    params.push(String(produceType));
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    const limit = Number(maxPrice);
    if (!Number.isNaN(limit)) {
      conditions.push('price_per_unit <= ?');
      params.push(limit);
    }
  }

  let orderBy = 'created_at DESC';
  if (sort === 'price_asc') orderBy = 'price_per_unit ASC';
  if (sort === 'price_desc') orderBy = 'price_per_unit DESC';
  if (sort === 'stock_desc') orderBy = 'stock_quantity DESC';

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const products = await fetchProductsWithRatings(whereClause, params, orderBy);

  res.json({ products });
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const [product] = await fetchProductsWithRatings('WHERE id = ?', [req.params.id]);
  if (!product) {
    return res.status(404).json({ error: 'Produce listing not found' });
  }
  res.json({ product });
}));

router.post('/', optionalAuth, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const {
    cropName,
    category = 'Vegetables',
    pricePerUnit,
    unit = 'kg',
    stockQuantity,
    minOrderQty = 5,
    harvestDate,
    produceType = 'conventional',
    imageUrl = '',
    description = '',
    pickupLocation = 'Kolar APMC Yard, Karnataka',
    deliveryAvailable = true,
    farmerId,
    farmerName,
    farmerLocality = 'Kolar APMC Mandi Belt, Karnataka'
  } = body;

  if (!cropName || Number(pricePerUnit) <= 0 || !Number.isFinite(Number(stockQuantity)) || Number(stockQuantity) <= 0 || !harvestDate) {
    return res.status(400).json({ error: 'Crop name, price (> 0), stock (> 0), and harvest date are required' });
  }

  const rawMin = minOrderQty === undefined || minOrderQty === null || minOrderQty === ''
    ? PLATFORM_MIN_ORDER_QTY
    : Number(minOrderQty);
  if (!Number.isFinite(rawMin) || Math.round(rawMin) < PLATFORM_MIN_ORDER_QTY) {
    return res.status(400).json({ error: `Minimum order quantity must be at least ${PLATFORM_MIN_ORDER_QTY}` });
  }
  const normalizedMinOrderQty = Math.round(rawMin);
  if (normalizedMinOrderQty > Number(stockQuantity)) {
    return res.status(400).json({
      error: `Available stock must be at least the minimum order quantity (${normalizedMinOrderQty})`
    });
  }

  const id = `prod-ka-${Date.now()}`;
  const resolvedFarmerId = req.user?.id || farmerId || 'farm-101';
  const resolvedFarmerName = req.user?.name || farmerName || 'Raghavendra Kulkarni';

  const trimmedImage = String(imageUrl || '').trim();
  const safeCategorySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360"><rect width="600" height="360" fill="#dcfce7"/><text x="300" y="185" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#15803d">${String(cropName || category).slice(0, 24).replace(/[<>&"']/g, '')}</text></svg>`;
  const resolvedImageUrl = trimmedImage || `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(safeCategorySvg)}`;

  await dbRun(
    `INSERT INTO products (
      id, farmer_id, farmer_name, farmer_locality, farmer_verified,
      crop_name, category, price_per_unit, unit, stock_quantity, min_order_qty,
      harvest_date, produce_type, image_url, description, pickup_location, delivery_available
    ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      resolvedFarmerId,
      resolvedFarmerName,
      farmerLocality,
      String(cropName).trim(),
      String(category),
      Number(pricePerUnit),
      String(unit),
      Number(stockQuantity),
      normalizedMinOrderQty,
      String(harvestDate),
      produceType === 'organic' ? 'organic' : 'conventional',
      resolvedImageUrl,
      String(description),
      String(pickupLocation),
      deliveryAvailable ? 1 : 0
    ]
  );

  const created = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'products' });
  res.status(201).json({ product: mapProductRow(created) });
}));

router.patch('/:id', optionalAuth, asyncRoute(async (req, res) => {
  const existing = await dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!existing) {
    return res.status(404).json({ error: 'Produce listing not found' });
  }
  if (req.user && existing.farmer_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'You can only edit your own harvest listings' });
  }

  const {
    pricePerUnit = existing.price_per_unit,
    stockQuantity = existing.stock_quantity,
    minOrderQty,
    harvestDate = existing.harvest_date,
    description = existing.description,
    cropName = existing.crop_name
  } = req.body || {};

  const normalizedPrice = Number(pricePerUnit);
  const normalizedStock = Number(stockQuantity);
  if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
    return res.status(400).json({ error: 'Price per unit must be greater than 0' });
  }
  if (!Number.isFinite(normalizedStock) || normalizedStock <= 0) {
    return res.status(400).json({ error: 'Stock quantity must be greater than 0' });
  }

  const rawMin = minOrderQty === undefined || minOrderQty === null || minOrderQty === ''
    ? Math.max(PLATFORM_MIN_ORDER_QTY, Number(existing.min_order_qty || PLATFORM_MIN_ORDER_QTY))
    : Number(minOrderQty);
  if (!Number.isFinite(rawMin) || Math.round(rawMin) < PLATFORM_MIN_ORDER_QTY) {
    return res.status(400).json({ error: `Minimum order quantity must be at least ${PLATFORM_MIN_ORDER_QTY}` });
  }
  const normalizedMinOrderQty = Math.round(rawMin);
  if (normalizedMinOrderQty > normalizedStock) {
    return res.status(400).json({
      error: `Available stock must be at least the minimum order quantity (${normalizedMinOrderQty})`
    });
  }

  await dbRun(
    `UPDATE products
     SET crop_name = ?, price_per_unit = ?, stock_quantity = ?, min_order_qty = ?, harvest_date = ?, description = ?
     WHERE id = ?`,
    [
      String(cropName),
      normalizedPrice,
      Math.round(normalizedStock),
      normalizedMinOrderQty,
      String(harvestDate),
      String(description),
      req.params.id
    ]
  );

  const updated = await dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'products' });
  res.json({ product: mapProductRow(updated) });
}));

router.delete('/:id', optionalAuth, asyncRoute(async (req, res) => {
  const existing = await dbGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!existing) {
    return res.status(404).json({ error: 'Produce listing not found' });
  }
  if (req.user && existing.farmer_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'You can only archive your own harvest listings' });
  }

  await dbRun('DELETE FROM products WHERE id = ?', [req.params.id]);
  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'products' });
  res.json({ deleted: true, id: req.params.id });
}));

export default router;

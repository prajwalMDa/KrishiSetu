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
  const safeCategorySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dcfce7"/><stop offset="100%" stop-color="#ffffff"/></linearGradient></defs><rect width="600" height="360" fill="url(#g)"/><circle cx="95" cy="70" r="64" fill="#86efac" fill-opacity="0.28"/><circle cx="515" cy="295" r="82" fill="#86efac" fill-opacity="0.24"/><circle cx="300" cy="180" r="46" fill="#15803d" fill-opacity="0.1" stroke="#15803d" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="6 5"/><path d="M300 193 V162 M288 174 L300 162 L312 174 M282 187 V195 C282 198.3 284.7 201 288 201 H312 C315.3 201 318 198.3 318 195 V187" fill="none" stroke="#15803d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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

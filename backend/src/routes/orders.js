import express from 'express';
import { db, fetchAllOrders, fetchOrderById, fetchProductsWithRatings } from '../db.js';
import { optionalAuth } from '../middleware/auth.js';
import { broadcastMarketEvent } from '../services/wsHub.js';

const router = express.Router();

function formatIstTimestamp() {
  return new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

router.get('/', (_req, res) => {
  res.json({ orders: fetchAllOrders() });
});

router.post('/', optionalAuth, (req, res) => {
  const { items, customerName, customerPhone, customerAddress, fulfillment = 'delivery', buyerId = null, buyerEmail = null } = req.body || {};

  if (!Array.isArray(items) || items.length === 0 || !customerName || !customerPhone || !customerAddress) {
    return res.status(400).json({ error: 'Missing required order details or cart items' });
  }

  const resolvedBuyerId = buyerId || req.user?.id || null;
  const resolvedBuyerEmail = buyerEmail || req.user?.email || null;

  const baseNum = Math.floor(1000 + Math.random() * 9000);
  const nowTime = new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit'
  });
  const normalizedFulfillment = fulfillment === 'pickup' ? 'pickup' : 'delivery';

  const insertOrder = db.prepare(`
    INSERT INTO orders (
      order_id, customer_name, customer_phone, customer_address,
      product_id, seller_id, buyer_id, buyer_email,
      crop_name, quantity, unit, total_price, status, order_date, fulfillment
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `);
  const decrementStock = db.prepare(`
    UPDATE products SET stock_quantity = MAX(0, stock_quantity - ?) WHERE id = ?
  `);

  const createdOrderIds = [];

  try {
    db.exec('BEGIN TRANSACTION');

    items.forEach((item, idx) => {
      const productId = item.productId || item.product?.id;
      const qty = Math.max(1, Number(item.quantity || 1));

      const dbProd = productId ? db.prepare('SELECT * FROM products WHERE id = ?').get(productId) : null;
      if (dbProd && dbProd.stock_quantity < qty) {
        throw new Error(`Insufficient stock for ${dbProd.crop_name}`);
      }

      const sellerId = dbProd ? dbProd.farmer_id : (item.product?.farmerId || null);
      const cropName = dbProd ? dbProd.crop_name : (item.product?.cropName || 'Karnataka Produce');
      if (resolvedBuyerId && sellerId && sellerId === resolvedBuyerId) {
        throw new Error(`You cannot purchase your own published crop (${cropName})`);
      }
      const unit = dbProd ? dbProd.unit : (item.product?.unit || 'kg');
      const unitPrice = dbProd ? dbProd.price_per_unit : Number(item.product?.pricePerUnit || 0);
      const totalPrice = Math.round(unitPrice * qty * 100) / 100;
      const orderId = `ORD-KA-${baseNum + idx}`;

      insertOrder.run(
        orderId,
        String(customerName).trim(),
        String(customerPhone).trim(),
        String(customerAddress).trim(),
        productId || null,
        sellerId,
        resolvedBuyerId,
        resolvedBuyerEmail,
        cropName,
        qty,
        unit,
        totalPrice,
        `Today, ${nowTime}`,
        normalizedFulfillment
      );

      if (dbProd) {
        decrementStock.run(qty, productId);
      }

      createdOrderIds.push(orderId);
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(400).json({ error: err.message || 'Failed to place order' });
  }

  const orders = fetchAllOrders();
  const products = fetchProductsWithRatings();

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.status(201).json({
    orderId: createdOrderIds[0],
    createdOrderIds,
    orders,
    products
  });
});

router.patch('/:orderId/status', optionalAuth, (req, res) => {
  const { status } = req.body || {};
  if (!['pending', 'confirmed', 'out_for_delivery', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE order_id = ?').get(req.params.orderId);
  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (existing.status === 'cancelled') {
    return res.status(400).json({ error: 'Cancelled orders cannot change status' });
  }

  const nowStamp = formatIstTimestamp();
  const confirmedAt = existing.confirmed_at || (status !== 'pending' ? nowStamp : null);
  const dispatchedAt =
    existing.dispatched_at ||
    (status === 'out_for_delivery' || status === 'completed' ? nowStamp : null);
  const deliveredAt = existing.delivered_at || (status === 'completed' ? nowStamp : null);

  db.prepare(
    'UPDATE orders SET status = ?, confirmed_at = ?, dispatched_at = ?, delivered_at = ? WHERE order_id = ?'
  ).run(status, confirmedAt, dispatchedAt, deliveredAt, req.params.orderId);

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.json({ order: fetchOrderById(req.params.orderId) });
});

router.post('/:orderId/review', optionalAuth, (req, res) => {
  const { rating, comment = '' } = req.body || {};
  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
  }

  const existing = db.prepare('SELECT * FROM orders WHERE order_id = ?').get(req.params.orderId);
  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (existing.status !== 'completed') {
    return res.status(400).json({ error: 'Only delivered orders can be reviewed' });
  }

  if (req.user) {
    const isBuyer =
      (existing.buyer_id && existing.buyer_id === req.user.id) ||
      (existing.buyer_email && existing.buyer_email === req.user.email);
    if (!isBuyer && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only the buyer can review this order' });
    }
  }

  const reviewId = `rev-${Date.now()}`;
  const buyerName = req.user?.name || existing.customer_name || 'KrishiSetu Buyer';

  db.prepare(`
    INSERT INTO reviews (id, order_id, product_id, farmer_id, buyer_id, buyer_name, rating, comment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_id) DO UPDATE SET
      rating = excluded.rating,
      comment = excluded.comment
  `).run(
    reviewId,
    existing.order_id,
    existing.product_id,
    existing.seller_id,
    req.user?.id || existing.buyer_id,
    buyerName,
    numericRating,
    String(comment || '').trim().slice(0, 400)
  );

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.status(201).json({
    order: fetchOrderById(req.params.orderId),
    orders: fetchAllOrders(),
    products: fetchProductsWithRatings()
  });
});

router.post('/:orderId/cancel', optionalAuth, (req, res) => {
  const { reason = 'Cancelled by user', cancelledBy } = req.body || {};
  const existing = db.prepare('SELECT * FROM orders WHERE order_id = ?').get(req.params.orderId);

  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (existing.status === 'cancelled') {
    return res.status(400).json({ error: 'Order is already cancelled' });
  }
  if (existing.status === 'out_for_delivery' || existing.status === 'completed') {
    return res.status(400).json({ error: 'Dispatched or delivered orders cannot be cancelled' });
  }

  let resolvedCancelledBy = cancelledBy === 'seller' ? 'seller' : 'buyer';
  if (req.user) {
    const isSeller = existing.seller_id && existing.seller_id === req.user.id;
    const isBuyer =
      (existing.buyer_id && existing.buyer_id === req.user.id) ||
      (existing.buyer_email && existing.buyer_email === req.user.email);
    if (!isSeller && !isBuyer && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized to cancel this order' });
    }
    resolvedCancelledBy = isSeller ? 'seller' : 'buyer';
  }

  const cancelledAt = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });

  const restoreStock = db.prepare(`
    UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?
  `);

  try {
    db.exec('BEGIN TRANSACTION');

    db.prepare(`
      UPDATE orders
      SET status = 'cancelled',
          cancellation_reason = ?,
          cancelled_by = ?,
          cancelled_at = ?
      WHERE order_id = ?
    `).run(
      String(reason || 'Cancelled by user').trim(),
      resolvedCancelledBy,
      cancelledAt,
      existing.order_id
    );

    if (existing.product_id && Number(existing.quantity) > 0) {
      restoreStock.run(Number(existing.quantity), existing.product_id);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: err.message || 'Failed to cancel order' });
  }

  const order = fetchOrderById(existing.order_id);
  const orders = fetchAllOrders();
  const products = fetchProductsWithRatings();

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.json({ order, orders, products });
});

export default router;

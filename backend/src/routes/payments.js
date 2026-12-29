import express from 'express';
import {
  dbGet,
  dbRun,
  asyncRoute,
  fetchAllOrders,
  fetchOrderById,
  getEffectiveMinOrderQty
} from '../db.js';
import { optionalAuth } from '../middleware/auth.js';
import { broadcastMarketEvent } from '../services/wsHub.js';
import {
  getRazorpayConfig,
  createRazorpayOrder,
  createRazorpayPaymentLink,
  ensureRazorpayPaymentCaptured,
  verifyRazorpaySignature
} from '../services/razorpay.js';
import { sendPaymentSlipEmail } from '../services/email.js';

const router = express.Router();

/**
 * Public Razorpay configuration check (exposes public Key ID only, never Secret).
 */
router.get('/razorpay/config', (_req, res) => {
  const { configured, keyId, mode, currency } = getRazorpayConfig();
  res.json({ configured, keyId, mode, currency });
});

/**
 * Creates a server-verified Razorpay Order for cart items or an existing unpaid order.
 */
router.post('/razorpay/order', optionalAuth, asyncRoute(async (req, res) => {
  const { items, fulfillment = 'delivery', orderId = null } = req.body || {};
  let totalInr = 0;
  let receipt = `ks_${Date.now()}`;
  const notes = {};

  if (orderId) {
    const existing = await dbGet('SELECT * FROM orders WHERE order_id = ?', [orderId]);
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existing.status === 'cancelled') {
      return res.status(400).json({ error: 'Cancelled orders cannot be paid' });
    }
    if (existing.payment_status === 'paid') {
      return res.status(400).json({ error: 'Order is already paid' });
    }
    totalInr = Number(existing.total_price || 0);
    receipt = existing.order_id;
    notes.order_id = existing.order_id;
  } else if (Array.isArray(items) && items.length > 0) {
    const resolvedBuyerId = req.user?.id || null;
    for (const item of items) {
      const productId = item.productId || item.product?.id;
      const qty = Math.max(1, Number(item.quantity || 1));
      const dbProd = productId
        ? await dbGet('SELECT * FROM products WHERE id = ?', [productId])
        : null;

      if (dbProd) {
        if (Number(dbProd.stock_quantity) < qty) {
          return res.status(400).json({ error: `Insufficient stock for ${dbProd.crop_name}` });
        }
        const minQty = getEffectiveMinOrderQty(dbProd.stock_quantity, dbProd.min_order_qty);
        if (qty < minQty) {
          return res.status(400).json({
            error: `Minimum order quantity for ${dbProd.crop_name} is ${minQty} ${dbProd.unit}`
          });
        }
      }

      const sellerId = dbProd ? dbProd.farmer_id : (item.product?.farmerId || null);
      const cropName = dbProd ? dbProd.crop_name : (item.product?.cropName || 'Karnataka Produce');
      if (resolvedBuyerId && sellerId && sellerId === resolvedBuyerId) {
        return res.status(400).json({ error: `You cannot purchase your own published crop (${cropName})` });
      }

      const unitPrice = dbProd ? Number(dbProd.price_per_unit) : Number(item.product?.pricePerUnit || 0);
      totalInr += unitPrice * qty;
    }

    if (fulfillment !== 'pickup') {
      totalInr += 50;
    }
    notes.fulfillment = fulfillment === 'pickup' ? 'pickup' : 'delivery';
    notes.item_count = String(items.length);
  } else {
    return res.status(400).json({ error: 'Provide cart items or an existing orderId to initialize payment.' });
  }

  try {
    const rzpOrder = await createRazorpayOrder({
      amountPaise: Math.round(totalInr * 100),
      receipt,
      notes
    });
    res.status(201).json(rzpOrder);
  } catch (err) {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Unable to initialize Razorpay order',
      code: err.code || undefined
    });
  }
}));

/**
 * Generates a live/test Razorpay Payment Link URL rendered as a scannable QR on invoices and order modals.
 */
router.post('/razorpay/qr', optionalAuth, asyncRoute(async (req, res) => {
  const { orderId = null, amountInr = null, description = '' } = req.body || {};

  let totalInr = Number(amountInr || 0);
  let resolvedOrderId = '';
  let resolvedDesc = description || 'KrishiSetu Karnataka Produce Payment';
  let customerName = '';
  let customerPhone = '';
  let customerEmail = '';

  if (orderId) {
    const existing = await dbGet('SELECT * FROM orders WHERE order_id = ?', [orderId]);
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existing.status === 'cancelled') {
      return res.status(400).json({ error: 'Cancelled orders cannot generate a payment QR' });
    }
    if (existing.payment_status === 'paid') {
      return res.json({
        alreadyPaid: true,
        orderId: existing.order_id,
        razorpayPaymentId: existing.razorpay_payment_id || null
      });
    }
    totalInr = Number(existing.total_price || 0);
    resolvedOrderId = existing.order_id;
    resolvedDesc = `KrishiSetu Order ${existing.order_id} - ${existing.crop_name}`;
    customerName = existing.customer_name || '';
    customerPhone = existing.customer_phone || '';
    customerEmail = existing.buyer_email || '';
  }

  if (!Number.isFinite(totalInr) || totalInr < 1) {
    return res.status(400).json({ error: 'Provide a valid orderId or amountInr (>= 1) for Razorpay QR.' });
  }

  try {
    const link = await createRazorpayPaymentLink({
      amountPaise: Math.round(totalInr * 100),
      orderId: resolvedOrderId,
      description: resolvedDesc,
      customerName,
      customerPhone,
      customerEmail
    });
    res.status(201).json(link);
  } catch (err) {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Unable to generate Razorpay QR link',
      code: err.code || undefined
    });
  }
}));

/**
 * Verifies a completed Razorpay Checkout payment signature and marks matching orders paid.
 */
router.post('/razorpay/verify', optionalAuth, asyncRoute(async (req, res) => {
  const {
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    orderId = null,
    orderIds = []
  } = req.body || {};

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res.status(400).json({ error: 'Missing Razorpay verification fields' });
  }

  const valid = verifyRazorpaySignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  });

  if (!valid) {
    return res.status(400).json({ error: 'Invalid Razorpay payment signature' });
  }

  const targetIds = Array.isArray(orderIds) && orderIds.length > 0
    ? orderIds
    : orderId
      ? [orderId]
      : [];

  for (const id of targetIds) {
    const existing = await dbGet('SELECT total_price FROM orders WHERE order_id = ?', [id]);
    if (existing && Number(existing.total_price || 0) >= 1) {
      await ensureRazorpayPaymentCaptured({
        paymentId: razorpayPaymentId,
        amountPaise: Math.round(Number(existing.total_price) * 100)
      });
    }
    await dbRun(
      `UPDATE orders
       SET payment_method = 'razorpay',
           payment_status = 'paid',
           razorpay_order_id = ?,
           razorpay_payment_id = ?
       WHERE order_id = ?`,
      [razorpayOrderId, razorpayPaymentId, id]
    );
  }

  if (targetIds.length > 0) {
    broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  }

  const [updatedOrder, orders] = await Promise.all([
    targetIds.length === 1 ? fetchOrderById(targetIds[0]) : Promise.resolve(null),
    fetchAllOrders()
  ]);

  const paidOrders = orders.filter((o) => targetIds.includes(o.orderId));
  const receiptEmail = paidOrders[0]?.buyerEmail || req.user?.email || '';
  if (receiptEmail && paidOrders.length > 0) {
    const totalPaidInr = paidOrders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
    await Promise.allSettled([
      sendPaymentSlipEmail({
        to: receiptEmail,
        customerName: paidOrders[0]?.customerName || req.user?.name || '',
        orders: paidOrders,
        totalPaidInr,
        razorpayOrderId,
        razorpayPaymentId
      })
    ]);
  }

  res.json({
    verified: true,
    razorpayOrderId,
    razorpayPaymentId,
    order: updatedOrder,
    orders
  });
}));

export default router;

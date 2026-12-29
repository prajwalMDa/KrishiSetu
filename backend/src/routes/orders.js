import express from 'express';
import {
  dbGet,
  dbRun,
  withTransaction,
  asyncRoute,
  fetchAllOrders,
  fetchOrderById,
  fetchProductsWithRatings,
  getEffectiveMinOrderQty
} from '../db.js';
import { optionalAuth } from '../middleware/auth.js';
import { broadcastMarketEvent } from '../services/wsHub.js';
import {
  verifyRazorpaySignature,
  ensureRazorpayPaymentCaptured,
  createRazorpayRefund,
  fetchRazorpayRefundStatus
} from '../services/razorpay.js';
import {
  sendOrderConfirmedEmail,
  sendPaymentSlipEmail,
  sendRefundSuccessEmail
} from '../services/email.js';

const router = express.Router();

function formatIstTimestamp() {
  return new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

router.get('/', asyncRoute(async (_req, res) => {
  const orders = await fetchAllOrders();
  const pendingRefundOrders = orders.filter(
    (o) =>
      o.paymentStatus === 'refunded' &&
      o.refundId &&
      !String(o.refundId).startsWith('rfnd_ka_') &&
      o.refundStatus !== 'processed'
  );

  if (pendingRefundOrders.length > 0) {
    let anyUpdated = false;
    const refundEmailTasks = [];
    await Promise.all(
      pendingRefundOrders.slice(0, 8).map(async (order) => {
        const liveStatus = await fetchRazorpayRefundStatus(order.refundId);
        if (liveStatus && liveStatus !== order.refundStatus) {
          await dbRun('UPDATE orders SET refund_status = ? WHERE order_id = ?', [
            liveStatus,
            order.orderId
          ]);
          anyUpdated = true;
          if (liveStatus === 'processed' && order.buyerEmail) {
            const flagRow = await dbGet(
              'SELECT refund_email_sent FROM orders WHERE order_id = ?',
              [order.orderId]
            );
            if (flagRow && Number(flagRow.refund_email_sent || 0) === 0) {
              await dbRun('UPDATE orders SET refund_email_sent = 1 WHERE order_id = ?', [
                order.orderId
              ]);
              refundEmailTasks.push(
                sendRefundSuccessEmail({
                  to: order.buyerEmail,
                  order: { ...order, refundStatus: 'processed' }
                })
              );
            }
          }
        }
      })
    );
    if (refundEmailTasks.length > 0) {
      await Promise.allSettled(refundEmailTasks);
    }
    if (anyUpdated) {
      return res.json({ orders: await fetchAllOrders() });
    }
  }

  res.json({ orders });
}));

router.post('/', optionalAuth, asyncRoute(async (req, res) => {
  const {
    items,
    customerName,
    customerPhone,
    customerAddress,
    fulfillment = 'delivery',
    buyerId = null,
    buyerEmail = null,
    paymentMethod = 'cod',
    razorpayOrderId = null,
    razorpayPaymentId = null,
    razorpaySignature = null
  } = req.body || {};

  if (!Array.isArray(items) || items.length === 0 || !customerName || !customerPhone || !customerAddress) {
    return res.status(400).json({ error: 'Missing required order details or cart items' });
  }

  const normalizedPaymentMethod = paymentMethod === 'razorpay' ? 'razorpay' : 'cod';
  let normalizedPaymentStatus = 'pending';

  if (normalizedPaymentMethod === 'razorpay') {
    const validSignature = verifyRazorpaySignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });
    if (!validSignature) {
      return res.status(400).json({ error: 'Razorpay payment signature verification failed' });
    }
    normalizedPaymentStatus = 'paid';
    const expectedSubtotalPaise = Math.round(
      items.reduce((sum, item) => sum + Math.max(1, Number(item.quantity || 1)) * Number(item.product?.pricePerUnit || 0), 0) * 100
    );
    const deliveryPaise = fulfillment === 'pickup' ? 0 : 5000;
    if (expectedSubtotalPaise + deliveryPaise >= 100) {
      await ensureRazorpayPaymentCaptured({
        paymentId: razorpayPaymentId,
        amountPaise: expectedSubtotalPaise + deliveryPaise
      });
    }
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
  const createdOrderIds = [];

  try {
    await withTransaction(async (tx) => {
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const productId = item.productId || item.product?.id;
        const qty = Math.max(1, Number(item.quantity || 1));

        const dbProd = productId
          ? await tx.get('SELECT * FROM products WHERE id = ?', [productId])
          : null;
        if (dbProd) {
          if (Number(dbProd.stock_quantity) < qty) {
            throw new Error(`Insufficient stock for ${dbProd.crop_name}`);
          }
          const minQty = getEffectiveMinOrderQty(dbProd.stock_quantity, dbProd.min_order_qty);
          if (qty < minQty) {
            throw new Error(`Minimum order quantity for ${dbProd.crop_name} is ${minQty} ${dbProd.unit}`);
          }
        }

        const sellerId = dbProd ? dbProd.farmer_id : (item.product?.farmerId || null);
        const cropName = dbProd ? dbProd.crop_name : (item.product?.cropName || 'Karnataka Produce');
        if (resolvedBuyerId && sellerId && sellerId === resolvedBuyerId) {
          throw new Error(`You cannot purchase your own published crop (${cropName})`);
        }
        const unit = dbProd ? dbProd.unit : (item.product?.unit || 'kg');
        const unitPrice = dbProd ? Number(dbProd.price_per_unit) : Number(item.product?.pricePerUnit || 0);
        const totalPrice = Math.round(unitPrice * qty * 100) / 100;
        const orderId = `ORD-KA-${baseNum + idx}`;

        await tx.run(
          `INSERT INTO orders (
            order_id, customer_name, customer_phone, customer_address,
            product_id, seller_id, buyer_id, buyer_email,
            crop_name, quantity, unit, total_price, status, order_date, fulfillment,
            payment_method, payment_status, razorpay_order_id, razorpay_payment_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
          [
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
            normalizedFulfillment,
            normalizedPaymentMethod,
            normalizedPaymentStatus,
            razorpayOrderId || null,
            razorpayPaymentId || null
          ]
        );

        if (dbProd) {
          await tx.run(
            'UPDATE products SET stock_quantity = CASE WHEN stock_quantity - ? < 0 THEN 0 ELSE stock_quantity - ? END WHERE id = ?',
            [qty, qty, productId]
          );
        }

        createdOrderIds.push(orderId);
      }
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to place order' });
  }

  const [orders, products] = await Promise.all([fetchAllOrders(), fetchProductsWithRatings()]);

  const createdOrders = orders.filter((o) => createdOrderIds.includes(o.orderId));
  const emailTasks = [];
  if (resolvedBuyerEmail && createdOrders.length > 0) {
    emailTasks.push(
      sendOrderConfirmedEmail({
        to: resolvedBuyerEmail,
        customerName: String(customerName).trim(),
        orders: createdOrders,
        fulfillment: normalizedFulfillment,
        customerAddress: String(customerAddress).trim(),
        stage: 'placed'
      })
    );
    if (normalizedPaymentMethod === 'razorpay') {
      const itemsSum = createdOrders.reduce((s, o) => s + Number(o.totalPrice || 0), 0);
      const deliveryFee = normalizedFulfillment === 'pickup' ? 0 : 50;
      emailTasks.push(
        sendPaymentSlipEmail({
          to: resolvedBuyerEmail,
          customerName: String(customerName).trim(),
          orders: createdOrders,
          totalPaidInr: itemsSum + deliveryFee,
          razorpayOrderId: razorpayOrderId || '',
          razorpayPaymentId: razorpayPaymentId || ''
        })
      );
    }
  }
  if (emailTasks.length > 0) {
    await Promise.allSettled(emailTasks);
  }

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.status(201).json({
    orderId: createdOrderIds[0],
    createdOrderIds,
    orders,
    products
  });
}));

router.patch('/:orderId/status', optionalAuth, asyncRoute(async (req, res) => {
  const { status } = req.body || {};
  if (!['pending', 'confirmed', 'out_for_delivery', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }

  const existing = await dbGet('SELECT * FROM orders WHERE order_id = ?', [req.params.orderId]);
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

  await dbRun(
    'UPDATE orders SET status = ?, confirmed_at = ?, dispatched_at = ?, delivered_at = ? WHERE order_id = ?',
    [status, confirmedAt, dispatchedAt, deliveredAt, req.params.orderId]
  );

  const updatedOrder = await fetchOrderById(req.params.orderId);
  if (status === 'confirmed' && existing.status !== 'confirmed' && updatedOrder?.buyerEmail) {
    await Promise.allSettled([
      sendOrderConfirmedEmail({
        to: updatedOrder.buyerEmail,
        customerName: updatedOrder.customerName,
        orders: [updatedOrder],
        fulfillment: updatedOrder.fulfillment,
        customerAddress: updatedOrder.customerAddress,
        stage: 'confirmed'
      })
    ]);
  }

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.json({ order: updatedOrder });
}));

router.post('/:orderId/review', optionalAuth, asyncRoute(async (req, res) => {
  const { rating, comment = '' } = req.body || {};
  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
  }

  const existing = await dbGet('SELECT * FROM orders WHERE order_id = ?', [req.params.orderId]);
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

  await dbRun(
    `INSERT INTO reviews (id, order_id, product_id, farmer_id, buyer_id, buyer_name, rating, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (order_id) DO UPDATE SET
       rating = EXCLUDED.rating,
       comment = EXCLUDED.comment`,
    [
      reviewId,
      existing.order_id,
      existing.product_id,
      existing.seller_id,
      req.user?.id || existing.buyer_id,
      buyerName,
      numericRating,
      String(comment || '').trim().slice(0, 400)
    ]
  );

  const [order, orders, products] = await Promise.all([
    fetchOrderById(req.params.orderId),
    fetchAllOrders(),
    fetchProductsWithRatings()
  ]);

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.status(201).json({ order, orders, products });
}));

router.post('/:orderId/cancel', optionalAuth, asyncRoute(async (req, res) => {
  const { reason = 'Cancelled by user', cancelledBy } = req.body || {};
  const existing = await dbGet('SELECT * FROM orders WHERE order_id = ?', [req.params.orderId]);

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

  const cancelledAt = formatIstTimestamp();
  const isPaidOrder = existing.payment_status === 'paid';
  let refundInfo = null;

  if (isPaidOrder) {
    const refundResult = await createRazorpayRefund({
      paymentId: existing.razorpay_payment_id,
      amountPaise: Math.round(Number(existing.total_price || 0) * 100),
      notes: {
        order_id: existing.order_id,
        cancelled_by: resolvedCancelledBy
      }
    });
    refundInfo = {
      refundId: refundResult.refundId,
      refundStatus: refundResult.refundStatus || 'initiated',
      refundAmount: Number(existing.total_price || 0),
      refundedAt: cancelledAt
    };
  }

  const immediateRefundProcessed = refundInfo?.refundStatus === 'processed';

  await withTransaction(async (tx) => {
    await tx.run(
      `UPDATE orders
       SET status = 'cancelled',
           cancellation_reason = ?,
           cancelled_by = ?,
           cancelled_at = ?,
           payment_status = ?,
           refund_id = ?,
           refund_status = ?,
           refund_amount = ?,
           refunded_at = ?,
           refund_email_sent = ?
       WHERE order_id = ?`,
      [
        String(reason || 'Cancelled by user').trim(),
        resolvedCancelledBy,
        cancelledAt,
        isPaidOrder ? 'refunded' : existing.payment_status,
        refundInfo ? refundInfo.refundId : existing.refund_id || null,
        refundInfo ? refundInfo.refundStatus : existing.refund_status || null,
        refundInfo ? refundInfo.refundAmount : existing.refund_amount || null,
        refundInfo ? refundInfo.refundedAt : existing.refunded_at || null,
        immediateRefundProcessed ? 1 : Number(existing.refund_email_sent || 0),
        existing.order_id
      ]
    );

    if (existing.product_id && Number(existing.quantity) > 0) {
      await tx.run(
        'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?',
        [Number(existing.quantity), existing.product_id]
      );
    }
  });

  const [order, orders, products] = await Promise.all([
    fetchOrderById(existing.order_id),
    fetchAllOrders(),
    fetchProductsWithRatings()
  ]);

  if (immediateRefundProcessed && order?.buyerEmail && Number(existing.refund_email_sent || 0) === 0) {
    await Promise.allSettled([
      sendRefundSuccessEmail({
        to: order.buyerEmail,
        order
      })
    ]);
  }

  broadcastMarketEvent({ type: 'marketplace_sync', entity: 'orders' });
  res.json({ order, orders, products });
}));

export default router;

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';

// Use isolated in-memory SQLite database so tests never touch production data
process.env.DB_PATH = ':memory:';

const { initializeDatabase } = await import('../src/db.js');
const { default: authRoutes } = await import('../src/routes/auth.js');
const { default: productRoutes } = await import('../src/routes/products.js');
const { default: orderRoutes } = await import('../src/routes/orders.js');
const { default: paymentRoutes } = await import('../src/routes/payments.js');
const { default: marketRoutes } = await import('../src/routes/market.js');
const { default: chatRoutes } = await import('../src/routes/chat.js');

let server;
let baseUrl;
let wsUrl;

test.before(async () => {
  await initializeDatabase();
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/market', marketRoutes);
  app.use('/api/chat', chatRoutes);

  server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/market' });
  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'connected' }));
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      wsUrl = `ws://127.0.0.1:${port}/ws/market`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
});

test('GET /api/products returns seeded Karnataka produce', async () => {
  const res = await fetch(`${baseUrl}/api/products`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.products));
  assert.ok(body.products.length >= 24);
  const categories = new Set(body.products.map((p) => p.category));
  assert.ok(categories.has('Vegetables'));
  assert.ok(categories.has('Fruits'));
  assert.ok(categories.has('Grains'));
  assert.ok(categories.has('Leafy Greens'));
  const distinctFarmers = new Set(body.products.map((p) => p.farmerId));
  assert.ok(distinctFarmers.size >= 15);
});

test('GET /api/market/benchmarks and /api/market/candles return valid OHLC bars', async () => {
  const benchRes = await fetch(`${baseUrl}/api/market/benchmarks`);
  assert.equal(benchRes.status, 200);
  const bench = await benchRes.json();
  assert.ok(bench.regions.length > 0);
  assert.ok(bench.summaries.length >= 10);

  const belagaviRes = await fetch(
    `${baseUrl}/api/market/benchmarks?region=${encodeURIComponent('Belagavi Central Vegetable Yard')}`
  );
  assert.equal(belagaviRes.status, 200);
  const belagaviBench = await belagaviRes.json();
  assert.equal(belagaviBench.selectedRegion, 'Belagavi Central Vegetable Yard');
  assert.ok(belagaviBench.summaries.some((s) => s.cropName === 'Green Peas'));
  assert.ok(belagaviBench.summaries.some((s) => s.cropName === 'Sweet Potato'));

  const candlesRes = await fetch(`${baseUrl}/api/market/candles?crop=Tomato&timeframe=15m`);
  assert.equal(candlesRes.status, 200);
  const candlesData = await candlesRes.json();
  assert.ok(candlesData.candles.length > 10);
  const first = candlesData.candles[0];
  assert.ok(typeof first.time === 'number' && first.high >= first.low);
});

test('Auth register, login, and /me flow works cleanly', async () => {
  const uniqueEmail = `tester_${Date.now()}@karnataka.in`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Grower', email: uniqueEmail, password: 'secret' })
  });
  assert.equal(regRes.status, 201);
  const regBody = await regRes.json();
  assert.ok(regBody.token);
  assert.equal(regBody.user.email, uniqueEmail);

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${regBody.token}` }
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.email, uniqueEmail);
});

test('Product CRUD + transactional Order decrements stock atomically', async () => {
  // Reject publishing with 0 stock or minOrderQty < 5
  const zeroStockRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cropName: 'Zero Stock Crop',
      category: 'Vegetables',
      pricePerUnit: 25,
      unit: 'kg',
      stockQuantity: 0,
      minOrderQty: 5,
      harvestDate: '2026-12-11',
      produceType: 'organic'
    })
  });
  assert.equal(zeroStockRes.status, 400);

  const lowMinRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cropName: 'Low Min Crop',
      category: 'Vegetables',
      pricePerUnit: 25,
      unit: 'kg',
      stockQuantity: 40,
      minOrderQty: 1,
      harvestDate: '2026-12-11',
      produceType: 'organic'
    })
  });
  assert.equal(lowMinRes.status, 400);

  const createRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cropName: 'Test Hassan Potato',
      category: 'Vegetables',
      pricePerUnit: 25,
      unit: 'kg',
      stockQuantity: 40,
      harvestDate: '2026-12-11',
      produceType: 'organic'
    })
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()).product;

  // Update price
  const patchRes = await fetch(`${baseUrl}/api/products/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pricePerUnit: 28, stockQuantity: 40 })
  });
  assert.equal(patchRes.status, 200);
  assert.equal((await patchRes.json()).product.pricePerUnit, 28);

  // Reject editing stock to 0 or minOrderQty < 5
  const badPatchStock = await fetch(`${baseUrl}/api/products/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stockQuantity: 0 })
  });
  assert.equal(badPatchStock.status, 400);

  const badPatchMin = await fetch(`${baseUrl}/api/products/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minOrderQty: 1 })
  });
  assert.equal(badPatchMin.status, 400);

  // Reject order below minimum order quantity (1 kg < default 5 kg)
  const lowQtyRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: created.id, quantity: 1 }],
      customerName: 'Small Buyer',
      customerPhone: '+91 98860 00099',
      customerAddress: 'Indiranagar, Bengaluru',
      fulfillment: 'delivery'
    })
  });
  assert.equal(lowQtyRes.status, 400);
  const lowQtyBody = await lowQtyRes.json();
  assert.match(lowQtyBody.error, /Minimum order quantity/i);

  // Place transactional order for 5 kg -> remaining stock should become 35
  const orderRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: created.id, quantity: 5 }],
      customerName: 'Automated Test Buyer',
      customerPhone: '+91 98860 00000',
      customerAddress: 'Indiranagar, Bengaluru',
      fulfillment: 'delivery'
    })
  });
  assert.equal(orderRes.status, 201);
  const orderBody = await orderRes.json();
  const updatedProd = orderBody.products.find((p) => p.id === created.id);
  assert.equal(updatedProd.stockQuantity, 35);

  // Cancel order -> status becomes cancelled and stock restores atomically back to 40
  const cancelRes = await fetch(`${baseUrl}/api/orders/${orderBody.orderId}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Ordered wrong quantity', cancelledBy: 'buyer' })
  });
  assert.equal(cancelRes.status, 200);
  const cancelBody = await cancelRes.json();
  assert.equal(cancelBody.order.status, 'cancelled');
  assert.equal(cancelBody.order.cancellationReason, 'Ordered wrong quantity');
  assert.equal(cancelBody.products.find((p) => p.id === created.id).stockQuantity, 40);

  // Re-cancelling an already cancelled order returns 400
  const secondCancel = await fetch(`${baseUrl}/api/orders/${orderBody.orderId}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Duplicate cancel' })
  });
  assert.equal(secondCancel.status, 400);

  // Cleanup test product
  const delRes = await fetch(`${baseUrl}/api/products/${created.id}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
});

test('Delivery lifecycle (out_for_delivery -> completed) and grower review flow work cleanly', async () => {
  const orderRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: 'prod-1', quantity: 5 }],
      customerName: 'Vikram Joshi',
      customerPhone: '+91 98450 55555',
      customerAddress: 'Indiranagar, Bengaluru',
      fulfillment: 'delivery'
    })
  });
  assert.equal(orderRes.status, 201);
  const { orderId } = await orderRes.json();

  // Reject review before delivery
  const earlyReview = await fetch(`${baseUrl}/api/orders/${orderId}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 5, comment: 'Too early' })
  });
  assert.equal(earlyReview.status, 400);

  // Advance pending -> confirmed -> out_for_delivery -> completed
  for (const nextStatus of ['confirmed', 'out_for_delivery', 'completed']) {
    const patch = await fetch(`${baseUrl}/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus })
    });
    assert.equal(patch.status, 200);
    const patchBody = await patch.json();
    assert.equal(patchBody.order.status, nextStatus);
  }

  // Submit 5-star review after delivery
  const reviewRes = await fetch(`${baseUrl}/api/orders/${orderId}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 5, comment: 'Sweet firm Kolar tomatoes!' })
  });
  assert.equal(reviewRes.status, 201);
  const reviewBody = await reviewRes.json();
  assert.equal(reviewBody.order.review.rating, 5);
  const prod = reviewBody.products.find((p) => p.id === 'prod-1');
  assert.ok(prod.reviewCount >= 1);
  assert.equal(prod.avgRating, 5);
});

test('Multi-user trade isolation: sellerId and buyerId are tracked separately per user', async () => {
  // Login as Ananya
  const ananyaLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ananya@bengaluru.in', password: 'krishi123' })
  }).then((r) => r.json());

  // Login as Raghavendra
  const farmerLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'raghavendra@kolar.in', password: 'krishi123' })
  }).then((r) => r.json());

  // Ananya publishes a harvest -> must belong to Ananya, not Raghavendra
  const created = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ananyaLogin.token}`
    },
    body: JSON.stringify({
      cropName: 'Ananya Fresh Coriander',
      category: 'Leafy Greens',
      pricePerUnit: 20,
      unit: 'kg',
      stockQuantity: 30,
      minOrderQty: 5,
      harvestDate: '2026-12-11',
      produceType: 'organic'
    })
  }).then((r) => r.json());

  assert.equal(created.product.farmerId, ananyaLogin.user.id);
  assert.equal(created.product.farmerName, 'Ananya Nair');

  // Raghavendra cannot edit Ananya's listing (403)
  const forbiddenPatch = await fetch(`${baseUrl}/api/products/${created.product.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${farmerLogin.token}`
    },
    body: JSON.stringify({ pricePerUnit: 999 })
  });
  assert.equal(forbiddenPatch.status, 403);

  // Raghavendra places an order for Ananya's harvest -> sellerId = Ananya, buyerId = Raghavendra
  const orderBody = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${farmerLogin.token}`
    },
    body: JSON.stringify({
      items: [{ productId: created.product.id, quantity: 5 }],
      customerName: farmerLogin.user.name,
      customerPhone: '+91 99000 11111',
      customerAddress: 'Kolar APMC Belt',
      fulfillment: 'pickup'
    })
  }).then((r) => r.json());

  const order = orderBody.orders.find((o) => o.orderId === orderBody.orderId);
  assert.equal(order.sellerId, ananyaLogin.user.id);
  assert.equal(order.buyerId, farmerLogin.user.id);

  // Ananya cannot purchase her own published listing (400)
  const selfBuyRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ananyaLogin.token}`
    },
    body: JSON.stringify({
      items: [{ productId: created.product.id, quantity: 1 }],
      customerName: ananyaLogin.user.name,
      customerPhone: '+91 98450 22222',
      customerAddress: 'Bellandur, Bengaluru',
      fulfillment: 'pickup'
    })
  });
  assert.equal(selfBuyRes.status, 400);
});

test('WebSocket /ws/market connects and receives initial payload', async () => {
  const msg = await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (e) => {
      const parsed = JSON.parse(e.data);
      ws.close();
      resolve(parsed);
    };
    ws.onerror = reject;
  });
  assert.equal(msg.type, 'connected');
});

test('GET /api/chat/status and POST /api/chat stream Kolar mandi response seamlessly', async () => {
  const statusRes = await fetch(`${baseUrl}/api/chat/status`);
  assert.equal(statusRes.status, 200);
  const statusBody = await statusRes.json();
  assert.equal(statusBody.configured, true);
  assert.ok(statusBody.model);

  const badReq = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(badReq.status, 400);

  const chatRes = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      language: 'en',
      messages: [
        { id: '1', role: 'user', parts: [{ type: 'text', text: "Today's Kolar mandi vegetable prices?" }] }
      ]
    })
  });
  assert.equal(chatRes.status, 200);
  const sseText = await chatRes.text();
  assert.match(sseText, /Kolar APMC Mandi/);
  assert.match(sseText, /Tomato/);

  // Hindi support & live-token safe fallback when no GEMINI_API_KEY is set
  const hiRes = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      language: 'hi',
      messages: [{ id: '2', role: 'user', parts: [{ type: 'text', text: 'Kolar mandi bhav' }] }]
    })
  });
  assert.equal(hiRes.status, 200);
  const hiText = await hiRes.text();
  assert.match(hiText, /Kolar APMC|मंडी/);

  const liveTokRes = await fetch(`${baseUrl}/api/chat/live-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'hi' })
  });
  assert.equal(liveTokRes.status, 200);
  const liveTokBody = await liveTokRes.json();
  assert.equal(typeof liveTokBody.available, 'boolean');
  assert.ok(liveTokBody.model);
});

test('Razorpay config, HMAC signature verification, and verified order creation work securely', async () => {
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;

  try {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    const uncfgRes = await fetch(`${baseUrl}/api/payments/razorpay/config`);
    assert.equal(uncfgRes.status, 200);
    const uncfg = await uncfgRes.json();
    assert.equal(uncfg.configured, false);
    assert.equal(uncfg.keyId, null);

    // Configure Test Mode credentials in environment
    process.env.RAZORPAY_KEY_ID = 'rzp_test_krishisetu_123';
    process.env.RAZORPAY_KEY_SECRET = 'test_secret_krishisetu_456';

    const cfgRes = await fetch(`${baseUrl}/api/payments/razorpay/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.configured, true);
    assert.equal(cfg.keyId, 'rzp_test_krishisetu_123');
    assert.equal(cfg.mode, 'test');
    assert.equal('keySecret' in cfg, false);

    // Reject Razorpay order initialization below minimum order quantity
    const lowRzpRes = await fetch(`${baseUrl}/api/payments/razorpay/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-1', quantity: 1 }],
        fulfillment: 'pickup'
      })
    });
    assert.equal(lowRzpRes.status, 400);

    // Reject tampered signature when placing Razorpay order
    const badOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-1', quantity: 1 }],
        customerName: 'Test Buyer',
        customerPhone: '+91 98860 00001',
        customerAddress: 'Bengaluru, Karnataka',
        fulfillment: 'pickup',
        paymentMethod: 'razorpay',
        razorpayOrderId: 'order_test_999',
        razorpayPaymentId: 'pay_test_999',
        razorpaySignature: 'invalid_hmac_signature'
      })
    });
    assert.equal(badOrderRes.status, 400);

    // Create valid HMAC-SHA256 signature and place verified Razorpay order
    const rzpOrderId = 'order_test_valid_001';
    const rzpPaymentId = 'pay_test_valid_001';
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex');

    const okOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-1', quantity: 5 }],
        customerName: 'Test Buyer',
        customerPhone: '+91 98860 00001',
        customerAddress: 'Bengaluru, Karnataka',
        fulfillment: 'pickup',
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: validSig
      })
    });
    assert.equal(okOrderRes.status, 201);
    const okOrderBody = await okOrderRes.json();
    const createdOrder = okOrderBody.orders.find((o) => o.orderId === okOrderBody.orderId);
    assert.equal(createdOrder.paymentMethod, 'razorpay');
    assert.equal(createdOrder.paymentStatus, 'paid');
    assert.equal(createdOrder.razorpayOrderId, rzpOrderId);
    assert.equal(createdOrder.razorpayPaymentId, rzpPaymentId);

    // Also test settling an existing COD order afterwards via POST /api/payments/razorpay/verify
    const codOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-1', quantity: 5 }],
        customerName: 'COD Buyer',
        customerPhone: '+91 98860 00002',
        customerAddress: 'Mysuru, Karnataka',
        fulfillment: 'pickup',
        paymentMethod: 'cod'
      })
    });
    assert.equal(codOrderRes.status, 201);
    const codBody = await codOrderRes.json();

    const rzpLaterOrderId = 'order_later_002';
    const rzpLaterPaymentId = 'pay_later_002';
    const validLaterSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${rzpLaterOrderId}|${rzpLaterPaymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${baseUrl}/api/payments/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: codBody.orderId,
        razorpayOrderId: rzpLaterOrderId,
        razorpayPaymentId: rzpLaterPaymentId,
        razorpaySignature: validLaterSig
      })
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.verified, true);
    assert.equal(verifyBody.order.paymentMethod, 'razorpay');
    assert.equal(verifyBody.order.paymentStatus, 'paid');
    assert.equal(verifyBody.order.razorpayPaymentId, rzpLaterPaymentId);

    // Already-paid order returns alreadyPaid: true cleanly on /api/payments/razorpay/qr
    const paidQrRes = await fetch(`${baseUrl}/api/payments/razorpay/qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: codBody.orderId })
    });
    assert.equal(paidQrRes.status, 200);
    const paidQrBody = await paidQrRes.json();
    assert.equal(paidQrBody.alreadyPaid, true);

    // Missing order returns 404 on /api/payments/razorpay/qr
    const missingQrRes = await fetch(`${baseUrl}/api/payments/razorpay/qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'ORD-DOES-NOT-EXIST' })
    });
    assert.equal(missingQrRes.status, 404);

    // Cancelling a paid Razorpay order automatically triggers refund metadata + 24h status
    const cancelPaidRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(codBody.orderId)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Changed delivery schedule', cancelledBy: 'buyer' })
    });
    assert.equal(cancelPaidRes.status, 200);
    const cancelPaidBody = await cancelPaidRes.json();
    assert.equal(cancelPaidBody.order.status, 'cancelled');
    assert.equal(cancelPaidBody.order.paymentStatus, 'refunded');
    assert.equal(cancelPaidBody.order.refundStatus, 'initiated');
    assert.ok(cancelPaidBody.order.refundId);
    assert.ok(cancelPaidBody.order.refundAmount > 0);
    assert.ok(cancelPaidBody.order.refundedAt);
  } finally {
    if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevKeyId;
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
  }
});

test('OTP Auth: signup with OTP verification, OTP login, wrong-OTP rejection, and password reset work', async () => {
  const uniquePhone = `98${String(Date.now()).slice(-8)}`;

  // 1. Send signup OTP to mobile number
  const sendSignupRes = await fetch(`${baseUrl}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: uniquePhone, purpose: 'signup' })
  });
  assert.equal(sendSignupRes.status, 200);
  const signupOtp = await sendSignupRes.json();
  assert.equal(signupOtp.sent, true);
  assert.equal(signupOtp.channel, 'phone');
  assert.match(signupOtp.devOtp, /^\d{6}$/);

  // Immediate resend hits 25s cooldown (429)
  const cooldownRes = await fetch(`${baseUrl}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: uniquePhone, purpose: 'signup' })
  });
  assert.equal(cooldownRes.status, 429);

  // Registering with wrong OTP fails (400)
  const badSignupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Siddharth Gowda',
      email: uniquePhone,
      password: 'password123',
      locality: 'Mysuru, Karnataka',
      otpCode: '000000',
      requireOtp: true
    })
  });
  assert.equal(badSignupRes.status, 400);

  // Registering with valid OTP succeeds (201)
  const okSignupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Siddharth Gowda',
      email: uniquePhone,
      password: 'password123',
      locality: 'Mysuru, Karnataka',
      otpCode: signupOtp.devOtp,
      requireOtp: true
    })
  });
  assert.equal(okSignupRes.status, 201);
  const createdAuth = await okSignupRes.json();
  assert.ok(createdAuth.token);
  assert.equal(createdAuth.user.phone, `+91${uniquePhone}`);

  // 2. OTP Login flow works for registered phone/email
  const sendLoginRes = await fetch(`${baseUrl}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: uniquePhone, purpose: 'login' })
  });
  assert.equal(sendLoginRes.status, 200);
  const loginOtp = await sendLoginRes.json();

  const verifyLoginRes = await fetch(`${baseUrl}/api/auth/verify-otp-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: uniquePhone, code: loginOtp.devOtp })
  });
  assert.equal(verifyLoginRes.status, 200);
  const loginBody = await verifyLoginRes.json();
  assert.ok(loginBody.token);
  assert.equal(loginBody.user.id, createdAuth.user.id);

  // 3. Password Reset via OTP updates password and allows password login
  const sendResetRes = await fetch(`${baseUrl}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: uniquePhone, purpose: 'reset' })
  });
  assert.equal(sendResetRes.status, 200);
  const resetOtp = await sendResetRes.json();

  const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: uniquePhone,
      code: resetOtp.devOtp,
      newPassword: 'newStrongPass99'
    })
  });
  assert.equal(resetRes.status, 200);
  const resetBody = await resetRes.json();
  assert.equal(resetBody.reset, true);

  const pwLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: uniquePhone, password: 'newStrongPass99' })
  });
  assert.equal(pwLoginRes.status, 200);
});

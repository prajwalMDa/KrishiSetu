import crypto from 'node:crypto';

/**
 * Returns Razorpay API credentials and safe public config from environment variables.
 */
export function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const configured = Boolean(keyId && keySecret);
  const mode = !configured ? 'unconfigured' : keyId.startsWith('rzp_live_') ? 'live' : 'test';

  return {
    configured,
    keyId: configured ? keyId : null,
    keySecret: configured ? keySecret : null,
    mode,
    currency: 'INR'
  };
}

/**
 * Creates a Razorpay Order using the official REST Orders API (amount in paise).
 */
export async function createRazorpayOrder({ amountPaise, receipt, notes = {} }) {
  const { configured, keyId, keySecret } = getRazorpayConfig();
  if (!configured) {
    const err = new Error('Razorpay API keys are not configured on the server.');
    err.code = 'RAZORPAY_UNCONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const normalizedAmount = Math.round(Number(amountPaise));
  if (!Number.isFinite(normalizedAmount) || normalizedAmount < 100) {
    const err = new Error('Order amount must be at least ₹1.00 (100 paise) for Razorpay.');
    err.statusCode = 400;
    throw err;
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader
    },
    body: JSON.stringify({
      amount: normalizedAmount,
      currency: 'INR',
      payment_capture: 1,
      receipt: String(receipt || `rcpt_${Date.now()}`).slice(0, 40),
      notes
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.id) {
    const message = data?.error?.description || data?.error?.reason || 'Failed to create Razorpay order.';
    const err = new Error(message);
    err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw err;
  }

  return {
    razorpayOrderId: data.id,
    amountPaise: Number(data.amount || normalizedAmount),
    amountInr: Number(data.amount || normalizedAmount) / 100,
    currency: data.currency || 'INR',
    keyId
  };
}

/**
 * Sanitizes Indian phone input to E.164 (+91XXXXXXXXXX) for Razorpay Payment Links.
 */
function normalizeRazorpayContact(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 14) return `+${digits}`;
  return undefined;
}

/**
 * Creates a dynamic Razorpay Payment Link so invoices and modals can render a real Razorpay QR scanner.
 */
export async function createRazorpayPaymentLink({
  amountPaise,
  orderId = '',
  description = 'KrishiSetu Karnataka Produce Payment',
  customerName = '',
  customerPhone = '',
  customerEmail = ''
}) {
  const { configured, keyId, keySecret } = getRazorpayConfig();
  if (!configured) {
    const err = new Error('Razorpay API keys are not configured on the server.');
    err.code = 'RAZORPAY_UNCONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const normalizedAmount = Math.round(Number(amountPaise));
  if (!Number.isFinite(normalizedAmount) || normalizedAmount < 100) {
    const err = new Error('Payment amount must be at least ₹1.00 (100 paise) for Razorpay.');
    err.statusCode = 400;
    throw err;
  }

  const customer = {};
  if (customerName && String(customerName).trim()) {
    customer.name = String(customerName).trim().slice(0, 80);
  }
  const normalizedContact = normalizeRazorpayContact(customerPhone);
  if (normalizedContact) {
    customer.contact = normalizedContact;
  }
  if (customerEmail && String(customerEmail).includes('@')) {
    customer.email = String(customerEmail).trim();
  }

  const payload = {
    amount: normalizedAmount,
    currency: 'INR',
    accept_partial: false,
    description: String(description || 'KrishiSetu Karnataka Order').slice(0, 200),
    notify: { sms: false, email: false },
    notes: {
      platform: 'KrishiSetu Karnataka',
      ...(orderId ? { order_id: String(orderId) } : {})
    }
  };
  if (Object.keys(customer).length > 0) {
    payload.customer = customer;
  }

  const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const response = await fetch('https://api.razorpay.com/v1/payment_links/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.short_url) {
    const message = data?.error?.description || data?.error?.reason || 'Failed to generate Razorpay QR link.';
    const err = new Error(message);
    err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw err;
  }

  return {
    paymentLinkId: data.id,
    shortUrl: data.short_url,
    amountPaise: Number(data.amount || normalizedAmount),
    amountInr: Number(data.amount || normalizedAmount) / 100,
    currency: data.currency || 'INR'
  };
}

/**
 * Verifies Razorpay Checkout HMAC-SHA256 payment signature in constant time.
 */
export function verifyRazorpaySignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const { configured, keySecret } = getRazorpayConfig();
  if (!configured || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(String(razorpaySignature).trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Ensures an authorized Razorpay payment is captured so it reflects under Collected Amount and is immediately refundable.
 */
export async function ensureRazorpayPaymentCaptured({ paymentId, amountPaise }) {
  const { configured, keyId, keySecret } = getRazorpayConfig();
  if (!configured || !paymentId) return false;

  try {
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
    const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader
      },
      body: JSON.stringify({
        amount: Math.round(Number(amountPaise)),
        currency: 'INR'
      }),
      signal: AbortSignal.timeout(5000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Initiates a Razorpay refund for a captured payment and falls back gracefully if offline/unconfigured.
 */
export async function createRazorpayRefund({ paymentId, amountPaise = null, notes = {} }) {
  const { configured, keyId, keySecret } = getRazorpayConfig();
  if (!configured || !paymentId) {
    return {
      refundId: `rfnd_ka_${Date.now()}`,
      refundStatus: 'initiated',
      gatewaySynced: false
    };
  }

  try {
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
    const bodyPayload = {
      speed: 'normal',
      notes
    };
    if (Number.isFinite(Number(amountPaise)) && Number(amountPaise) >= 100) {
      bodyPayload.amount = Math.round(Number(amountPaise));
    }

    const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(5000)
    });

    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.id) {
      return {
        refundId: data.id,
        refundStatus: data.status || 'initiated',
        gatewaySynced: true
      };
    }
  } catch {
    // Fall back to recorded refund request so cancellation never blocks if gateway is unreachable
  }

  return {
    refundId: `rfnd_ka_${Date.now()}`,
    refundStatus: 'initiated',
    gatewaySynced: false
  };
}

/**
 * Fetches the live refund status ('pending' | 'processed' | 'failed') from Razorpay API.
 */
export async function fetchRazorpayRefundStatus(refundId) {
  const { configured, keyId, keySecret } = getRazorpayConfig();
  if (!configured || !refundId || String(refundId).startsWith('rfnd_ka_')) {
    return null;
  }

  try {
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
    const response = await fetch(`https://api.razorpay.com/v1/refunds/${encodeURIComponent(refundId)}`, {
      method: 'GET',
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(4000)
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data?.status) {
      return data.status;
    }
  } catch {
    // Ignore transient lookup failures so orders endpoint remains resilient
  }

  return null;
}

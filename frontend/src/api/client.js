const API_BASE = import.meta.env.VITE_API_URL || '';

function getAuthHeaders() {
  const token = sessionStorage.getItem('lfmis_ka_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),

  // Auth
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  sendOtp: (payload) => request('/api/auth/send-otp', { method: 'POST', body: JSON.stringify(payload) }),
  verifyOtpLogin: (payload) =>
    request('/api/auth/verify-otp-login', { method: 'POST', body: JSON.stringify(payload) }),
  resetPassword: (payload) =>
    request('/api/auth/reset-password', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),

  // Products
  getProducts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/products${qs ? `?${qs}` : ''}`);
  },
  createProduct: (payload) => request('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (id, payload) => request(`/api/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteProduct: (id) => request(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Orders
  getOrders: () => request('/api/orders'),
  createOrder: (payload) => request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
  updateOrderStatus: (orderId, status) =>
    request(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  cancelOrder: (orderId, reason, cancelledBy) =>
    request(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason, cancelledBy }),
    }),
  submitOrderReview: (orderId, rating, comment) =>
    request(`/api/orders/${encodeURIComponent(orderId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment }),
    }),

  // Payments (Razorpay)
  getRazorpayConfig: () => request('/api/payments/razorpay/config'),
  createRazorpayOrder: (payload) =>
    request('/api/payments/razorpay/order', { method: 'POST', body: JSON.stringify(payload) }),
  createRazorpayQr: (payload) =>
    request('/api/payments/razorpay/qr', { method: 'POST', body: JSON.stringify(payload) }),
  verifyRazorpayPayment: (payload) =>
    request('/api/payments/razorpay/verify', { method: 'POST', body: JSON.stringify(payload) }),

  // Market Telemetry
  getBenchmarks: (region = '') => {
    const qs = region ? new URLSearchParams({ region }).toString() : '';
    return request(`/api/market/benchmarks${qs ? `?${qs}` : ''}`);
  },
  getCandles: (crop, timeframe, region) => {
    const qs = new URLSearchParams({ crop, timeframe, region }).toString();
    return request(`/api/market/candles?${qs}`);
  },
  chatStatus: () => request('/api/chat/status'),
  createLiveCallToken: (language = 'en') =>
    request('/api/chat/live-token', { method: 'POST', body: JSON.stringify({ language }) }),
};

export function getMarketWebSocketUrl() {
  const explicit = import.meta.env.VITE_WS_URL;
  if (explicit) return explicit;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Connect directly to backend in Vite dev mode to avoid http-proxy ECONNABORTED noise
  if (import.meta.env.DEV) {
    return `${proto}//${window.location.hostname}:4000/ws/market`;
  }
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return `${proto}//${window.location.host}/ws/market`;
  }
  // Stateless serverless deployments (e.g. Vercel) do not expose persistent WS sockets
  return null;
}

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { INITIAL_PRODUCTS, MOCK_KARNATAKA_ORDERS } from '../data/mockData';
import { TRANSLATIONS } from '../data/translations';
import { api, getMarketWebSocketUrl } from '../api/client';

const AppContext = createContext(undefined);

export function getEffectiveMinOrderQty(product) {
  const baseMin = Math.max(1, Math.round(Number(product?.minOrderQty || 5)));
  const stock = Math.max(0, Number(product?.stockQuantity || 0));
  return stock > 0 ? Math.min(stock, baseMin) : baseMin;
}

const SESSION_KEYS = [
  'lfmis_ka_token',
  'lfmis_ka_user_id',
  'lfmis_ka_role',
  'lfmis_ka_email',
  'lfmis_ka_name',
  'lfmis_ka_locality',
];

function clearLegacyAuthLocalStorage() {
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
}

function saveTabSession(user, token) {
  if (token) sessionStorage.setItem('lfmis_ka_token', token);
  if (user) {
    sessionStorage.setItem('lfmis_ka_user_id', user.id);
    sessionStorage.setItem('lfmis_ka_role', user.role);
    sessionStorage.setItem('lfmis_ka_email', user.email);
    sessionStorage.setItem('lfmis_ka_name', user.name);
    sessionStorage.setItem('lfmis_ka_locality', user.locality || 'Karnataka, India');
  }
}

function clearTabSession() {
  SESSION_KEYS.forEach((key) => sessionStorage.removeItem(key));
}

export const AppProvider = ({ children }) => {
  const [products, setProducts] = useState(() => {
    const saved = localStorage.getItem('lfmis_ka_products');
    return saved ? JSON.parse(saved) : INITIAL_PRODUCTS;
  });

  const loggedOutFlag = sessionStorage.getItem('lfmis_ka_logged_out') === '1';
  const [userId, setUserId] = useState(() =>
    loggedOutFlag ? '' : sessionStorage.getItem('lfmis_ka_user_id') || 'user-consumer-1'
  );
  const [userRole, setUserRole] = useState(() => sessionStorage.getItem('lfmis_ka_role') || 'consumer');
  const [userEmail, setUserEmail] = useState(() =>
    loggedOutFlag ? '' : sessionStorage.getItem('lfmis_ka_email') || 'ananya@bengaluru.in'
  );
  const [userName, setUserName] = useState(() =>
    loggedOutFlag ? '' : sessionStorage.getItem('lfmis_ka_name') || 'Ananya Nair'
  );
  const [userLocality, setUserLocality] = useState(() =>
    sessionStorage.getItem('lfmis_ka_locality') || 'Bellandur, Bengaluru, Karnataka'
  );
  const [isLoggedIn, setIsLoggedIn] = useState(() => !loggedOutFlag);
  const [backendConnected, setBackendConnected] = useState(false);
  const [razorpayConfig, setRazorpayConfig] = useState({ configured: false, keyId: null, mode: 'unconfigured' });

  const [cart, setCart] = useState(() => {
    const uid = sessionStorage.getItem('lfmis_ka_user_id') || 'user-consumer-1';
    const saved = localStorage.getItem(`lfmis_ka_cart_${uid}`);
    return saved ? JSON.parse(saved) : [];
  });

  const [farmerOrders, setFarmerOrders] = useState(() => {
    const saved = localStorage.getItem('lfmis_ka_orders');
    return saved ? JSON.parse(saved) : MOCK_KARNATAKA_ORDERS;
  });

  // Language state: 'en' | 'kn' (Kannada)
  const [language, setLanguage] = useState(() => localStorage.getItem('lfmis_ka_lang') || 'en');

  // Dark / Light Theme state: 'light' | 'dark'
  const [theme, setTheme] = useState(() => localStorage.getItem('lfmis_ka_theme') || 'light');

  useEffect(() => {
    localStorage.setItem('lfmis_ka_lang', language);
  }, [language]);

  useEffect(() => {
    localStorage.setItem('lfmis_ka_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const t = TRANSLATIONS[language] || TRANSLATIONS.en;

  useEffect(() => {
    localStorage.setItem('lfmis_ka_products', JSON.stringify(products));
  }, [products]);

  const activeCartUserRef = useRef(userId);
  useEffect(() => {
    if (activeCartUserRef.current !== userId) {
      activeCartUserRef.current = userId;
      const saved = localStorage.getItem(`lfmis_ka_cart_${userId}`);
      setCart(saved ? JSON.parse(saved) : []);
      return;
    }
    localStorage.setItem(`lfmis_ka_cart_${userId}`, JSON.stringify(cart));
  }, [cart, userId]);

  useEffect(() => {
    localStorage.setItem('lfmis_ka_orders', JSON.stringify(farmerOrders));
  }, [farmerOrders]);

  // Hydrate initial products, orders, and per-tab authenticated user from backend when available
  useEffect(() => {
    let active = true;
    let socket = null;
    let reconnectTimer = null;
    clearLegacyAuthLocalStorage();

    async function syncMarketplaceData() {
      const [prodRes, orderRes] = await Promise.all([api.getProducts(), api.getOrders()]);
      if (!active) return;
      if (Array.isArray(prodRes.products)) {
        setProducts(prodRes.products);
        setCart((prev) =>
          prev.map((item) => {
            const fresh = prodRes.products.find((p) => p.id === item.product.id) || item.product;
            const minQty = getEffectiveMinOrderQty(fresh);
            const clamped = fresh.stockQuantity > 0
              ? Math.min(Math.max(minQty, item.quantity), fresh.stockQuantity)
              : item.quantity;
            return { ...item, product: fresh, quantity: clamped };
          })
        );
      }
      if (Array.isArray(orderRes.orders)) setFarmerOrders(orderRes.orders);
      setBackendConnected(true);
    }

    async function hydrateFromBackend() {
      try {
        await syncMarketplaceData();
        if (!active) return;

        api.getRazorpayConfig()
          .then((cfg) => {
            if (active && cfg) setRazorpayConfig(cfg);
          })
          .catch(() => {});

        const token = sessionStorage.getItem('lfmis_ka_token');
        if (token) {
          try {
            const me = await api.me();
            if (active && me.user) {
              saveTabSession(me.user, null);
              setUserId(me.user.id);
              setUserRole(me.user.role);
              setUserEmail(me.user.email);
              setUserName(me.user.name);
              setUserLocality(me.user.locality || 'Karnataka, India');
              setIsLoggedIn(true);
            }
          } catch {
            sessionStorage.removeItem('lfmis_ka_token');
          }
        }
      } catch {
        if (active) setBackendConnected(false);
      }
    }

    let pollInterval = null;

    function startPollingFallback() {
      if (pollInterval || !active) return;
      pollInterval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          syncMarketplaceData().catch(() => {});
        }
      }, 8000);
    }

    function connectSyncSocket() {
      if (!active) return;
      const wsUrl = getMarketWebSocketUrl();
      if (!wsUrl) {
        startPollingFallback();
        return;
      }
      try {
        socket = new WebSocket(wsUrl);
        socket.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'marketplace_sync') {
              syncMarketplaceData().catch(() => {});
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        socket.onclose = () => {
          if (active) {
            reconnectTimer = setTimeout(connectSyncSocket, 5000);
          }
        };
      } catch {
        startPollingFallback();
      }
    }

    hydrateFromBackend();
    connectSyncSocket();

    const handleFocus = () => {
      syncMarketplaceData().catch(() => {});
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      if (pollInterval) clearInterval(pollInterval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, []);

  const addToCart = (product, quantity = null) => {
    const minQty = getEffectiveMinOrderQty(product);
    const requested = quantity ?? minQty;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        const newQty = Math.min(Math.max(minQty, existing.quantity + requested), product.stockQuantity);
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, product, quantity: newQty } : item
        );
      }
      const initialQty = Math.min(Math.max(minQty, requested), product.stockQuantity);
      return [...prev, { product, quantity: initialQty }];
    });
  };

  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const updateCartQuantity = (productId, quantity) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id === productId) {
          const minQty = getEffectiveMinOrderQty(item.product);
          return {
            ...item,
            quantity: Math.min(Math.max(minQty, quantity), item.product.stockQuantity)
          };
        }
        return item;
      })
    );
  };

  const clearCart = () => setCart([]);

  const addProduct = async (newProdData) => {
    const payload = {
      ...newProdData,
      farmerId: userId,
      farmerName: userName,
      farmerLocality: newProdData.farmerLocality || userLocality || 'Karnataka, India',
      farmerVerified: true
    };

    try {
      const res = await api.createProduct(payload);
      if (res.product) {
        setProducts((prev) => [res.product, ...prev]);
        setBackendConnected(true);
        return res.product;
      }
    } catch {
      // Fallback to local state if backend is offline
    }

    const newProd = {
      ...payload,
      id: `prod-ka-${Date.now()}`
    };
    setProducts((prev) => [newProd, ...prev]);
    return newProd;
  };

  const updateProduct = async (productId, updatedFields) => {
    setProducts((prev) =>
      prev.map((prod) => (prod.id === productId ? { ...prod, ...updatedFields } : prod))
    );

    try {
      const res = await api.updateProduct(productId, updatedFields);
      if (res.product) {
        setProducts((prev) => prev.map((prod) => (prod.id === productId ? res.product : prod)));
      }
    } catch {
      // Optimistic local state preserved
    }
  };

  const deleteProduct = async (productId) => {
    setProducts((prev) => prev.filter((prod) => prod.id !== productId));
    try {
      await api.deleteProduct(productId);
    } catch {
      // Optimistic local state preserved
    }
  };

  const placeOrder = async ({
    items,
    customerName,
    customerPhone,
    customerAddress,
    fulfillment,
    paymentMethod = 'cod',
    razorpayOrderId = null,
    razorpayPaymentId = null,
    razorpaySignature = null
  }) => {
    try {
      const payload = {
        items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity, product: i.product })),
        customerName,
        customerPhone,
        customerAddress,
        fulfillment,
        buyerId: userId,
        buyerEmail: userEmail,
        paymentMethod,
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
      };
      const res = await api.createOrder(payload);
      if (Array.isArray(res.orders)) setFarmerOrders(res.orders);
      if (Array.isArray(res.products)) setProducts(res.products);
      clearCart();
      setBackendConnected(true);
      return res.orderId;
    } catch (err) {
      if (backendConnected) {
        throw err;
      }
    }

    const baseNum = Math.floor(1000 + Math.random() * 9000);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const createdOrders = items.map((item, idx) => ({
      orderId: `ORD-KA-${baseNum + idx}`,
      customerName,
      customerPhone,
      customerAddress,
      productId: item.product.id,
      sellerId: item.product.farmerId,
      buyerId: userId,
      buyerEmail: userEmail,
      cropName: item.product.cropName,
      quantity: item.quantity,
      unit: item.product.unit,
      totalPrice: item.product.pricePerUnit * item.quantity,
      status: 'pending',
      orderDate: `Today, ${nowTime}`,
      fulfillment,
      paymentMethod,
      paymentStatus: paymentMethod === 'razorpay' ? 'paid' : 'pending',
      razorpayOrderId,
      razorpayPaymentId
    }));

    setFarmerOrders((prev) => [...createdOrders, ...prev]);

    setProducts((prev) =>
      prev.map((prod) => {
        const orderedItem = items.find((i) => i.product.id === prod.id);
        if (!orderedItem) return prod;
        return {
          ...prod,
          stockQuantity: Math.max(0, prod.stockQuantity - orderedItem.quantity)
        };
      })
    );

    clearCart();
    return createdOrders[0]?.orderId || `ORD-KA-${baseNum}`;
  };

  const markOrderPaidWithRazorpay = async ({
    orderId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  }) => {
    const res = await api.verifyRazorpayPayment({
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });
    if (Array.isArray(res.orders)) {
      setFarmerOrders(res.orders);
    } else if (res.order) {
      setFarmerOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
    }
    return res.order;
  };

  const updateOrderStatus = async (orderId, status) => {
    setFarmerOrders((prev) =>
      prev.map((order) => (order.orderId === orderId ? { ...order, status } : order))
    );

    try {
      const res = await api.updateOrderStatus(orderId, status);
      if (res.order) {
        setFarmerOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      }
    } catch {
      // Optimistic local state preserved
    }
  };

  const cancelOrder = async (orderId, reason, cancelledBy = 'buyer') => {
    const targetOrder = farmerOrders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      throw new Error('Order not found');
    }
    if (targetOrder.status === 'cancelled') {
      throw new Error('Order is already cancelled');
    }
    if (targetOrder.status === 'completed') {
      throw new Error('Completed or dispatched orders cannot be cancelled');
    }

    const cancelledAt = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    try {
      const res = await api.cancelOrder(orderId, reason, cancelledBy);
      if (Array.isArray(res.orders)) {
        setFarmerOrders(res.orders);
      } else if (res.order) {
        setFarmerOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      }
      if (Array.isArray(res.products)) {
        setProducts(res.products);
      }
      return res.order;
    } catch (err) {
      // Only fall back locally when offline / unreachable; rethrow explicit API rejections (400/403/404)
      if (!backendConnected && !err?.status) {
        const isPaid = targetOrder.paymentStatus === 'paid';
        const localCancelled = {
          ...targetOrder,
          status: 'cancelled',
          cancellationReason: reason,
          cancelledBy,
          cancelledAt,
          ...(isPaid
            ? {
                paymentStatus: 'refunded',
                refundId: `rfnd_ka_${Date.now()}`,
                refundStatus: 'initiated',
                refundAmount: Number(targetOrder.totalPrice || 0),
                refundedAt: cancelledAt,
              }
            : {}),
        };
        setFarmerOrders((prev) =>
          prev.map((o) => (o.orderId === orderId ? localCancelled : o))
        );
        if (targetOrder.productId && targetOrder.quantity) {
          setProducts((prev) =>
            prev.map((p) =>
              p.id === targetOrder.productId
                ? { ...p, stockQuantity: p.stockQuantity + Number(targetOrder.quantity) }
                : p
            )
          );
        }
        return localCancelled;
      }
      throw err;
    }
  };

  const submitOrderReview = async (orderId, rating, comment) => {
    const res = await api.submitOrderReview(orderId, rating, comment);
    if (Array.isArray(res.orders)) {
      setFarmerOrders(res.orders);
    } else if (res.order) {
      setFarmerOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
    }
    if (Array.isArray(res.products)) {
      setProducts(res.products);
    }
    return res.order;
  };

  const applyUserSession = (user, token = null) => {
    sessionStorage.removeItem('lfmis_ka_logged_out');
    saveTabSession(user, token);
    clearLegacyAuthLocalStorage();
    setIsLoggedIn(true);
    setUserId(user.id);
    setUserEmail(user.email);
    setUserRole(user.role);
    if (user.name) setUserName(user.name);
    if (user.locality) setUserLocality(user.locality);
  };

  const login = async (email, role, password = '') => {
    if (!password) {
      return { ok: false, error: 'Password is required' };
    }
    try {
      const res = await api.login({ email, password, role });
      if (res.token && res.user) {
        applyUserSession({ ...res.user, locality: res.user.locality || 'Karnataka, India' }, res.token);
        setBackendConnected(true);
        return { ok: true, user: res.user };
      }
      return { ok: false, error: 'Invalid credentials' };
    } catch (err) {
      if (backendConnected || err?.status) {
        return { ok: false, error: err.message };
      }
      return { ok: false, error: 'Unable to reach authentication server' };
    }
  };

  const register = async ({
    name,
    email,
    phone = null,
    locality = 'Bengaluru, Karnataka',
    password,
    role = 'consumer',
    otpCode = null,
    requireOtp = false
  }) => {
    if (!password) {
      return { ok: false, error: 'Password is required' };
    }
    try {
      const res = await api.register({
        name,
        email,
        phone,
        locality,
        password,
        role,
        otpCode,
        requireOtp
      });
      if (res.token && res.user) {
        applyUserSession({ ...res.user, locality: res.user.locality || locality || 'Karnataka, India' }, res.token);
        setBackendConnected(true);
        return { ok: true, user: res.user };
      }
      return { ok: false, error: 'Registration failed' };
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to reach authentication server' };
    }
  };

  const sendOtp = async ({ identifier, purpose = 'login' }) => {
    return api.sendOtp({ identifier, purpose });
  };

  const verifyOtpLogin = async ({ identifier, code, role = 'consumer' }) => {
    try {
      const res = await api.verifyOtpLogin({ identifier, code, role });
      if (res.token && res.user) {
        applyUserSession({ ...res.user, locality: res.user.locality || 'Karnataka, India' }, res.token);
        setBackendConnected(true);
        return { ok: true, user: res.user };
      }
      return { ok: false, error: 'OTP verification failed' };
    } catch (err) {
      return { ok: false, error: err?.message || 'OTP verification failed' };
    }
  };

  const resetPasswordWithOtp = async ({ identifier, code, newPassword }) => {
    try {
      const res = await api.resetPassword({ identifier, code, newPassword });
      if (res.token && res.user) {
        applyUserSession({ ...res.user, locality: res.user.locality || 'Karnataka, India' }, res.token);
        setBackendConnected(true);
        return { ok: true, user: res.user };
      }
      return { ok: false, error: 'Password reset failed' };
    } catch (err) {
      return { ok: false, error: err?.message || 'Password reset failed' };
    }
  };

  const logout = () => {
    clearTabSession();
    clearLegacyAuthLocalStorage();
    sessionStorage.setItem('lfmis_ka_logged_out', '1');
    setIsLoggedIn(false);
    setUserId('');
    setUserEmail('');
    setUserName('');
  };

  return (
    <AppContext.Provider
      value={{
        products,
        cart,
        farmerOrders,
        userId,
        userRole,
        userEmail,
        userName,
        userLocality,
        isLoggedIn,
        backendConnected,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        addProduct,
        updateProduct,
        deleteProduct,
        placeOrder,
        markOrderPaidWithRazorpay,
        razorpayConfig,
        updateOrderStatus,
        cancelOrder,
        submitOrderReview,
        setUserRole,
        language,
        setLanguage,
        theme,
        toggleTheme,
        t,
        login,
        register,
        sendOtp,
        verifyOtpLogin,
        resetPasswordWithOtp,
        logout
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};

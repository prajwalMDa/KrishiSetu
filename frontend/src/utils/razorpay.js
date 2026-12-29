import QRCode from 'qrcode';
import { api } from '../api/client';

let razorpayLoaderPromise = null;

/**
 * Generates a scannable Razorpay Payment Link QR code PNG data URL for invoices & modals.
 */
export async function generateRazorpayOrderQr({ orderId, amountInr, description }) {
  const res = await api.createRazorpayQr({ orderId, amountInr, description });
  if (res.alreadyPaid || !res.shortUrl) {
    return res;
  }
  const qrDataUrl = await QRCode.toDataURL(res.shortUrl, {
    width: 220,
    margin: 1,
    color: {
      dark: '#14532d',
      light: '#ffffff',
    },
  });
  return {
    ...res,
    qrDataUrl,
  };
}

/**
 * Dynamically loads the official Razorpay Standard Checkout script once per session.
 */
export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (!razorpayLoaderPromise) {
    razorpayLoaderPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(true));
        existing.addEventListener('error', () => {
          razorpayLoaderPromise = null;
          reject(new Error('Unable to load Razorpay Checkout script.'));
        });
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        razorpayLoaderPromise = null;
        reject(new Error('Unable to load Razorpay Checkout. Please check your internet connection.'));
      };
      document.body.appendChild(script);
    });
  }
  return razorpayLoaderPromise;
}

/**
 * Opens Razorpay Standard Checkout modal and resolves with signature proof on payment capture.
 */
export async function openRazorpayCheckout({
  keyId,
  razorpayOrderId,
  amountPaise,
  currency = 'INR',
  customerName,
  customerEmail,
  customerPhone,
  description = 'KrishiSetu Karnataka Direct Farm Produce'
}) {
  await loadRazorpayCheckoutScript();

  return new Promise((resolve, reject) => {
    const RazorpayConstructor = window.Razorpay;
    if (!RazorpayConstructor) {
      reject(new Error('Razorpay SDK unavailable.'));
      return;
    }

    let settled = false;
    const instance = new RazorpayConstructor({
      key: keyId,
      amount: amountPaise,
      currency,
      name: 'KrishiSetu Karnataka',
      description,
      order_id: razorpayOrderId,
      prefill: {
        name: customerName || undefined,
        email: customerEmail || undefined,
        contact: customerPhone || undefined,
      },
      notes: {
        platform: 'KrishiSetu Karnataka Direct Market',
      },
      theme: {
        color: '#1b5e20',
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Payment cancelled before completion.'));
          }
        },
      },
      handler: (response) => {
        if (settled) return;
        settled = true;
        resolve({
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
      },
    });

    instance.on('payment.failed', (failure) => {
      if (settled) return;
      settled = true;
      const reason =
        failure?.error?.description ||
        failure?.error?.reason ||
        'Razorpay payment could not be completed.';
      reject(new Error(reason));
    });

    instance.open();
  });
}

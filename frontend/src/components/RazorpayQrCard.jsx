import React, { useEffect, useState } from 'react';
import { QrCode, ExternalLink } from 'lucide-react';
import { generateRazorpayOrderQr } from '../utils/razorpay';

/**
 * Renders a dynamic scannable Razorpay Payment Link QR code for an unpaid order.
 */
export const RazorpayQrCard = ({
  orderId,
  amount,
  compact = false,
  onQrReady,
  t,
}) => {
  const [qrState, setQrState] = useState({ loading: true, qrDataUrl: null, shortUrl: null, error: '' });
  const numericAmount = Number(amount || 0).toFixed(2);

  useEffect(() => {
    let active = true;
    if (!orderId && (!amount || Number(amount) < 1)) {
      setQrState({ loading: false, qrDataUrl: null, shortUrl: null, error: '' });
      return () => { active = false; };
    }

    setQrState((prev) => ({ ...prev, loading: true, error: '' }));
    generateRazorpayOrderQr({ orderId, amountInr: amount })
      .then((res) => {
        if (!active) return;
        if (res?.qrDataUrl && res?.shortUrl) {
          setQrState({ loading: false, qrDataUrl: res.qrDataUrl, shortUrl: res.shortUrl, error: '' });
          if (onQrReady) onQrReady({ qrDataUrl: res.qrDataUrl, shortUrl: res.shortUrl });
        } else {
          setQrState({ loading: false, qrDataUrl: null, shortUrl: null, error: '' });
        }
      })
      .catch((err) => {
        if (!active) return;
        setQrState({
          loading: false,
          qrDataUrl: null,
          shortUrl: null,
          error: err?.message || 'Unable to load Razorpay QR scanner',
        });
      });

    return () => {
      active = false;
    };
  }, [orderId, amount]);

  if (!qrState.loading && !qrState.qrDataUrl && !qrState.error) {
    return null;
  }

  const boxSize = compact ? 148 : 176;

  return (
    <div className="modal-surface-muted p-3 rounded-3 d-flex flex-column flex-sm-row align-items-center gap-3 text-start border border-success border-opacity-25">
      <div
        className="bg-white p-2 rounded-3 border shadow-sm flex-shrink-0 d-flex align-items-center justify-content-center"
        style={{ width: boxSize, height: boxSize }}
      >
        {qrState.loading ? (
          <div className="text-center text-muted small px-2">
            <div className="spinner-border spinner-border-sm text-success mb-1" role="status" />
            <div style={{ fontSize: '0.72rem' }}>{t.razorpayQrLoading || 'Generating Razorpay QR...'}</div>
          </div>
        ) : qrState.qrDataUrl ? (
          <img
            src={qrState.qrDataUrl}
            alt={`Razorpay Payment QR for ${orderId || 'Order'}`}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : (
          <div className="text-center text-muted small px-2" style={{ fontSize: '0.72rem' }}>
            {qrState.error}
          </div>
        )}
      </div>

      <div className="flex-grow-1 small">
        <div className="fw-bold text-success d-flex align-items-center gap-1 mb-1">
          <QrCode size={15} />
          <span>{t.razorpayQrHeading || 'Scan Razorpay QR to Pay'}</span>
        </div>
        <p className="text-muted mb-2" style={{ fontSize: '0.82rem' }}>
          {t.razorpayQrDesc || 'Scan with any phone camera to open Razorpay Checkout (UPI, Cards, Netbanking).'}
        </p>
        <div className="d-flex justify-content-between align-items-center pt-2 border-top" style={{ borderColor: 'var(--glass-border-darker)' }}>
          <span className="text-muted">{t.upiPayableLabel}</span>
          <strong className="text-success fs-6">₹{numericAmount}</strong>
        </div>
        {orderId && (
          <div className="d-flex justify-content-between align-items-center mt-1">
            <span className="text-muted">{t.colOrderRef}:</span>
            <span className="fw-semibold">{orderId}</span>
          </div>
        )}
        {qrState.shortUrl && (
          <div className="mt-2">
            <a
              href={qrState.shortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="small fw-semibold text-success text-decoration-none d-inline-flex align-items-center gap-1"
            >
              <span>{qrState.shortUrl.replace(/^https?:\/\//, '')}</span>
              <ExternalLink size={12} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

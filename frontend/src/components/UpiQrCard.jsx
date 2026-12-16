import React from 'react';
import { QrCode } from 'lucide-react';

/**
 * Displays the user's real Google Pay / UPI QR code for direct settlement.
 */
export const UpiQrCard = ({
  orderId,
  amount,
  compact = false,
  t,
}) => {
  const numericAmount = Number(amount || 0).toFixed(2);

  return (
    <div className="modal-surface-muted p-3 rounded-3 d-flex flex-column flex-sm-row align-items-center gap-3 text-start">
      <div
        className="bg-white p-2 rounded-3 border shadow-sm flex-shrink-0 d-flex align-items-center justify-content-center"
        style={{ width: compact ? 156 : 188, height: compact ? 156 : 188 }}
      >
        <img
          src="/upi-qr.png"
          alt={`Google Pay UPI QR for ${orderId || 'Order'}`}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>

      <div className="flex-grow-1 small">
        <div className="fw-bold text-success d-flex align-items-center gap-1 mb-1">
          <QrCode size={15} />
          <span>{t.upiQrHeading}</span>
        </div>
        <p className="text-muted mb-2" style={{ fontSize: '0.82rem' }}>
          {t.upiQrDesc}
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
      </div>
    </div>
  );
};

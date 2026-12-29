import React, { useState, useEffect } from 'react';
import { AlertTriangle, X, RotateCcw, Package, Check, CheckCircle2, Ban, Truck, Star, Clock } from 'lucide-react';
import { localizeCrop } from '../data/translations';
import { useModalBehavior } from '../hooks/useModalBehavior';

/**
 * Renders an order's live status label plus cancellation audit or review summary.
 */
export const OrderStatusCell = ({ order, t }) => {
  if (order.status === 'cancelled') {
    return (
      <div>
        <span className="small fw-semibold text-danger d-inline-flex align-items-center gap-1">
          <Ban size={13} />
          {t.statusCancelled}
        </span>
        {(order.cancelledBy || order.cancellationReason) && (
          <div className="small text-muted" style={{ maxWidth: '220px' }}>
            {order.cancelledBy === 'seller' ? t.cancelledBySeller : t.cancelledByBuyer}
            {order.cancellationReason ? ` • ${order.cancellationReason}` : ''}
          </div>
        )}
        {(order.paymentStatus === 'refunded' || order.refundStatus) && (
          <div className="small fw-semibold text-success d-inline-flex align-items-center gap-1 mt-1">
            {order.refundStatus === 'processed' ? <CheckCircle2 size={13} /> : <RotateCcw size={12} />}
            <span>
              {order.refundStatus === 'processed'
                ? t.refundSuccessBadge || 'Refund Successful'
                : t.refundBadge24h || 'Refund initiated (within 24 hrs)'}
            </span>
          </div>
        )}
      </div>
    );
  }

  const label =
    order.status === 'pending'
      ? t.statusPending
      : order.status === 'confirmed'
        ? t.statusConfirmed
        : order.status === 'out_for_delivery'
          ? t.statusOutForDelivery
          : t.statusCompleted;

  const colorClass =
    order.status === 'confirmed' || order.status === 'completed'
      ? 'text-success'
      : order.status === 'out_for_delivery'
        ? 'text-primary'
        : 'text-warning';

  return (
    <div>
      <span className={`small fw-semibold d-inline-flex align-items-center gap-1 ${colorClass}`}>
        {order.status === 'out_for_delivery' && <Truck size={13} />}
        {order.status === 'completed' && <Check size={13} />}
        {label}
      </span>
      {order.review && (
        <div className="small text-muted d-flex align-items-center gap-1">
          <Star size={11} className="text-warning" fill="currentColor" />
          <span>{order.review.rating}/5</span>
        </div>
      )}
    </div>
  );
};

/**
 * Shared Order Cancellation Confirmation Modal.
 * Uses a crisp opaque theme surface for high contrast in both light and dark modes.
 */
export const CancelOrderModal = ({
  order,
  roleContext = 'buyer',
  onClose,
  onConfirm,
  t,
  language,
}) => {
  const presets =
    roleContext === 'seller'
      ? [
          t.cancelReasonSeller1,
          t.cancelReasonSeller2,
          t.cancelReasonSeller3,
          t.cancelReasonSeller4,
        ]
      : [
          t.cancelReasonBuyer1,
          t.cancelReasonBuyer2,
          t.cancelReasonBuyer3,
          t.cancelReasonBuyer4,
        ];

  const [selectedPreset, setSelectedPreset] = useState(presets[0]);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [refundReceipt, setRefundReceipt] = useState(null);

  useEffect(() => {
    setRefundReceipt(null);
    setError('');
    setCustomNote('');
  }, [order?.orderId]);

  useModalBehavior(Boolean(order), onClose, submitting);

  if (!order) return null;

  const isOther = selectedPreset === '__other__';
  const isPaidOrder = order.paymentStatus === 'paid';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedNote = customNote.trim();
    if (isOther && !trimmedNote) {
      setError(t.cancelCustomRequired);
      return;
    }

    const finalReason = isOther
      ? trimmedNote
      : trimmedNote
        ? `${selectedPreset} — ${trimmedNote}`
        : selectedPreset;

    setSubmitting(true);
    try {
      const updated = await onConfirm(order.orderId, finalReason, roleContext);
      if (isPaidOrder || updated?.paymentStatus === 'refunded' || updated?.refundStatus) {
        setRefundReceipt(
          updated || {
            ...order,
            paymentStatus: 'refunded',
            refundStatus: 'initiated',
            refundAmount: Number(order.totalPrice || 0),
            refundId: `rfnd_ka_${Date.now()}`,
          }
        );
        return;
      }
      onClose();
    } catch (err) {
      setError(err?.message || 'Unable to cancel order right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (refundReceipt) {
    const refundedAmt = Number(refundReceipt.refundAmount ?? order.totalPrice ?? 0).toFixed(2);
    const isProcessed = refundReceipt.refundStatus === 'processed';
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="refund-initiated-title"
        className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
        style={{
          backgroundColor: 'rgba(15, 23, 42, 0.58)',
          backdropFilter: 'blur(4px)',
          overscrollBehavior: 'contain',
          zIndex: 1080,
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <div className="modal-surface w-100 overflow-hidden" style={{ maxWidth: '480px' }}>
          <div
            className="d-flex justify-content-between align-items-center gap-2 px-4 py-3 border-bottom"
            style={{ borderColor: 'var(--glass-border-darker)' }}
          >
            <div className="d-flex align-items-center gap-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  width: '36px',
                  height: '36px',
                  backgroundColor: 'rgba(25, 135, 84, 0.14)',
                  color: '#15803d',
                }}
              >
                <CheckCircle2 size={20} />
              </div>
              <div>
                <h5 id="refund-initiated-title" className="fw-bold mb-0 fs-6 text-success">
                  {t.refundPopupTitle || 'Refund Initiated'}
                </h5>
                <div className="small text-muted">
                  {t.refundPopupSubtitle || 'Order cancelled & refund queued'}
                </div>
              </div>
            </div>
            <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>

          <div className="p-4">
            <div
              className="p-3 rounded-3 mb-3 border"
              style={{
                backgroundColor: 'rgba(25, 135, 84, 0.1)',
                borderColor: 'rgba(25, 135, 84, 0.3)',
              }}
            >
              <div className="fw-bold text-success d-flex align-items-center gap-2 mb-1">
                {isProcessed ? <CheckCircle2 size={17} /> : <Clock size={17} />}
                <span>
                  {isProcessed
                    ? t.refundSuccessHeadline || 'Refund Successful — Processed by Razorpay'
                    : t.refundHeadline || 'Your cash will be refunded within 24 hours.'}
                </span>
              </div>
              <p className="small text-muted mb-0">
                {isProcessed
                  ? t.refundSuccessDesc ||
                    'Razorpay has processed your refund back to your original payment method.'
                  : t.refundSubDesc ||
                    'The full refund has been initiated back to your original Razorpay payment method (UPI, Card, or Netbanking).'}
              </p>
            </div>

            <div className="modal-surface-muted p-3 rounded-3 small d-flex flex-column gap-2">
              <div className="d-flex justify-content-between">
                <span className="text-muted">{t.colOrderRef}:</span>
                <span className="fw-bold">{refundReceipt.orderId || order.orderId}</span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-muted">{t.refundAmountLabel || 'Refund Amount:'}</span>
                <strong className="text-success fs-6">₹{refundedAmt}</strong>
              </div>
              {refundReceipt.refundId && (
                <div className="d-flex justify-content-between">
                  <span className="text-muted">{t.refundRefLabel || 'Refund Reference:'}</span>
                  <span className="fw-semibold">{refundReceipt.refundId}</span>
                </div>
              )}
              {(refundReceipt.razorpayPaymentId || order.razorpayPaymentId) && (
                <div className="d-flex justify-content-between">
                  <span className="text-muted">{t.razorpayRefLabel || 'Payment ID:'}</span>
                  <span className="fw-semibold">{refundReceipt.razorpayPaymentId || order.razorpayPaymentId}</span>
                </div>
              )}
              <div className="d-flex justify-content-between">
                <span className="text-muted">{t.refundDestLabel || 'Refund To:'}</span>
                <span className="fw-semibold">{t.refundDestValue || 'Original Payment Method'}</span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="text-muted">{t.refundTimelineLabel || 'Estimated Timeline:'}</span>
                <span className="fw-bold text-success">{t.refundTimelineValue || 'Within 24 hours'}</span>
              </div>
            </div>
          </div>

          <div
            className="modal-surface-muted px-4 py-3 border-top d-flex justify-content-end"
            style={{ borderColor: 'var(--glass-border-darker)' }}
          >
            <button type="button" className="btn btn-sm btn-glass-primary px-4 fw-semibold" onClick={onClose}>
              {t.refundDoneBtn || 'Done'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
        overscrollBehavior: 'contain',
        zIndex: 1080,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="modal-surface w-100 overflow-hidden"
        style={{
          maxWidth: '500px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          className="d-flex justify-content-between align-items-center gap-2 px-4 py-3 border-bottom"
          style={{ borderColor: 'var(--glass-border-darker)' }}
        >
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{
                width: '36px',
                height: '36px',
                backgroundColor: 'rgba(220, 53, 69, 0.12)',
                color: '#dc3545',
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <div>
              <h5 id="cancel-order-modal-title" className="fw-bold mb-0 fs-6 text-danger">
                {t.cancelModalTitle}
              </h5>
              <div className="small text-muted">{t.cancelModalSubtitle}</div>
            </div>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label={t.cancelBtn}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body + Pinned Footer */}
        <form
          onSubmit={handleSubmit}
          className="d-flex flex-column overflow-hidden"
          style={{ minHeight: 0 }}
        >
          <div className="p-4 pb-3 overflow-auto" style={{ overscrollBehavior: 'contain' }}>
            {/* Order Summary Card */}
            <div className="modal-surface-muted p-3 rounded-3 mb-3">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <span className="fw-bold small d-flex align-items-center gap-2">
                  <Package size={15} className="text-success" />
                  <span>{order.orderId}</span>
                </span>
                <span className="fw-bold text-success">₹{order.totalPrice}</span>
              </div>
              <div className="small text-muted d-flex flex-wrap align-items-center gap-1">
                <span className="text-capitalize fw-semibold">
                  {localizeCrop(order.cropName, language)}
                </span>
                <span>• {order.quantity} {order.unit}</span>
                {order.customerName ? <span>• {order.customerName}</span> : null}
              </div>
            </div>

            {/* Paid Order Automatic Refund Notice */}
            {isPaidOrder && (
              <div
                className="d-flex align-items-start gap-2 p-2 px-3 rounded-3 mb-3 small"
                style={{
                  backgroundColor: 'rgba(13, 148, 136, 0.1)',
                  border: '1px solid rgba(13, 148, 136, 0.28)',
                  color: 'var(--color-primary-dark)',
                }}
              >
                <CheckCircle2 size={16} className="text-success flex-shrink-0 mt-1" />
                <div>
                  <div className="fw-bold text-success">{t.refundPreNoticeTitle || 'Automatic 24-Hour Refund Eligible'}</div>
                  <div className="text-muted">{t.refundPreNoticeDesc || 'Cancelling this paid order will automatically initiate a 100% refund within 24 hours.'}</div>
                </div>
              </div>
            )}

            {/* Stock Reconciliation Notice */}
            <div
              className="d-flex align-items-start gap-2 p-2 px-3 rounded-3 mb-3 small"
              style={{
                backgroundColor: 'rgba(25, 135, 84, 0.08)',
                border: '1px solid rgba(25, 135, 84, 0.22)',
                color: 'var(--color-primary-dark)',
              }}
            >
              <RotateCcw size={15} className="text-success flex-shrink-0 mt-1" />
              <span>{t.cancelStockNotice}</span>
            </div>

            {/* Reason Options */}
            <div className="mb-3">
              <label className="form-label small fw-bold mb-2">{t.cancelReasonLabel}</label>
              <div className="d-flex flex-column gap-2">
                {[...presets, '__other__'].map((value) => {
                  const selected = selectedPreset === value;
                  const optionLabel = value === '__other__' ? t.cancelReasonOther : value;
                  return (
                    <label
                      key={value}
                      className={`d-flex align-items-center gap-2 px-3 py-2 rounded-3 small mb-0 ${
                        selected ? '' : 'modal-surface-muted'
                      }`}
                      style={{
                        cursor: 'pointer',
                        border: selected
                          ? '1px solid rgba(220, 53, 69, 0.5)'
                          : undefined,
                        backgroundColor: selected
                          ? 'rgba(220, 53, 69, 0.06)'
                          : undefined,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <input
                        type="radio"
                        name="cancelReason"
                        style={{ accentColor: '#dc3545' }}
                        checked={selected}
                        onChange={() => {
                          setSelectedPreset(value);
                          setError('');
                        }}
                        disabled={submitting}
                      />
                      <span className={selected ? 'fw-semibold' : ''}>{optionLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Optional Note */}
            <div className="mb-2">
              <label className="form-label small fw-semibold mb-1">
                {t.cancelNoteLabel} {isOther ? '*' : ''}
              </label>
              <textarea
                rows={2}
                className="form-control form-control-sm glass-input"
                placeholder={t.cancelNotePlaceholder}
                value={customNote}
                onChange={(e) => {
                  setCustomNote(e.target.value);
                  if (error) setError('');
                }}
                disabled={submitting}
              />
            </div>

            {error && (
              <div className="alert alert-danger py-2 px-3 small mt-2 mb-0" role="alert">
                {error}
              </div>
            )}
          </div>

          {/* Footer */}
          <div
            className="modal-surface-muted px-4 py-3 border-top d-flex justify-content-end gap-2"
            style={{ borderColor: 'var(--glass-border-darker)' }}
          >
            <button
              type="button"
              className="btn btn-sm btn-glass-outline px-3"
              onClick={onClose}
              disabled={submitting}
            >
              {t.keepOrderBtn}
            </button>
            <button
              type="submit"
              className="btn btn-sm btn-danger px-3 fw-semibold"
              disabled={submitting}
            >
              {submitting ? t.cancellingBtn : t.confirmCancelBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

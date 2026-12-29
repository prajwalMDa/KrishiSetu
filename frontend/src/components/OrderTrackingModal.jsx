import React, { useState } from 'react';
import {
  X,
  Check,
  Clock,
  Package,
  Truck,
  Ban,
  Printer,
  Star,
  MapPin,
  Receipt,
  CreditCard,
  Wallet
} from 'lucide-react';
import { localizeCrop, localizeUnit } from '../data/translations';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { api } from '../api/client';
import { openRazorpayCheckout, generateRazorpayOrderQr } from '../utils/razorpay';
import { RazorpayQrCard } from './RazorpayQrCard';

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Displays live 4-step delivery timeline, printable invoice + UPI QR,
 * and a post-delivery grower rating form.
 */
export const OrderTrackingModal = ({
  order,
  canReview = false,
  razorpayConfigured = false,
  onPayWithRazorpay,
  onClose,
  onSubmitReview,
  t,
  language,
}) => {
  const [rating, setRating] = useState(order?.review?.rating || 5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState(order?.review?.comment || '');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSaved, setReviewSaved] = useState(false);
  const [payingOnline, setPayingOnline] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [invoiceQr, setInvoiceQr] = useState(null);

  useModalBehavior(Boolean(order), onClose, submittingReview || payingOnline);

  if (!order) return null;

  const isCancelled = order.status === 'cancelled';
  const isPaidOnline = order.paymentStatus === 'paid';
  const isRefunded = order.paymentStatus === 'refunded' || Boolean(order.refundStatus);
  const isRefundProcessed = order.refundStatus === 'processed';
  const stageIndex =
    order.status === 'pending'
      ? 0
      : order.status === 'confirmed'
        ? 1
        : order.status === 'out_for_delivery'
          ? 2
          : order.status === 'completed'
            ? 3
            : -1;

  const steps = [
    { key: 'pending', label: t.stepOrderedLabel, time: order.orderDate, Icon: Clock },
    { key: 'confirmed', label: t.statusConfirmed, time: order.confirmedAt, Icon: Package },
    { key: 'out_for_delivery', label: t.statusOutForDelivery, time: order.dispatchedAt, Icon: Truck },
    { key: 'completed', label: t.statusCompleted, time: order.deliveredAt, Icon: Check },
  ];

  const handlePrintReceipt = async () => {
    const win = window.open('', '_blank', 'width=720,height=840');
    if (!win) {
      window.print();
      return;
    }

    let qrInfo = invoiceQr;
    if (!isPaidOnline && !isCancelled && razorpayConfigured && !qrInfo) {
      win.document.write('<p style="font-family:system-ui,sans-serif;padding:24px;">Preparing Razorpay invoice scanner...</p>');
      try {
        const fetched = await generateRazorpayOrderQr({ orderId: order.orderId, amountInr: order.totalPrice });
        if (fetched?.qrDataUrl) {
          qrInfo = { qrDataUrl: fetched.qrDataUrl, shortUrl: fetched.shortUrl };
          setInvoiceQr(qrInfo);
        }
      } catch {
        // Proceed gracefully without blocking invoice printing
      }
    }

    const cropLabel = escapeHtml(localizeCrop(order.cropName, language));
    const unitLabel = escapeHtml(localizeUnit(order.unit, language));
    win.document.open();
    win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KrishiSetu Invoice - ${escapeHtml(order.orderId)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #142017; padding: 32px; max-width: 680px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1e5235; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; color: #1e5235; }
    .meta { font-size: 13px; color: #526356; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin: 18px 0; }
    th, td { border-bottom: 1px solid #dce5de; padding: 10px 8px; text-align: left; font-size: 14px; }
    th { background: #f2f7f3; color: #133a24; }
    .total { font-size: 18px; font-weight: 800; color: #15803d; text-align: right; margin-top: 12px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #e8f2ea; color: #133a24; }
    .footer { margin-top: 28px; font-size: 12px; color: #738477; border-top: 1px solid #e5e7eb; padding-top: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">KrishiSetu Karnataka</div>
      <div class="meta">Direct Farm-to-Buyer Agricultural Invoice • 0% Brokerage</div>
    </div>
    <div style="text-align:right">
      <div class="badge">${escapeHtml(order.orderId)}</div>
      <div class="meta" style="margin-top:6px">${escapeHtml(order.orderDate)}</div>
    </div>
  </div>
  <div class="meta">
    <strong>Buyer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})<br/>
    <strong>Destination:</strong> ${escapeHtml(order.customerAddress)}<br/>
    <strong>Fulfillment:</strong> ${escapeHtml(order.fulfillment)} • <strong>Status:</strong> ${escapeHtml(order.status)}
  </div>
  <table>
    <thead>
      <tr><th>Produce</th><th>Quantity</th><th>Brokerage</th><th>Amount</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${cropLabel}</td>
        <td>${escapeHtml(order.quantity)} ${unitLabel}</td>
        <td>₹0 (Direct Margin)</td>
        <td><strong>₹${escapeHtml(order.totalPrice)}</strong></td>
      </tr>
    </tbody>
  </table>
  <div class="total">Total ${isRefunded ? 'Refunded' : isPaidOnline ? 'Paid' : 'Payable / Settled'}: ₹${escapeHtml(order.totalPrice)}</div>
  ${
    isRefunded
      ? `<div style="margin-top:16px; padding:12px; border:1px solid #86efac; background:#f0fdf4; border-radius:8px; font-size:13px; color:#14532d;">
           <strong>${isRefundProcessed ? 'Refund Successful — Processed by Razorpay' : 'Refund Initiated (Within 24 Hours)'}</strong><br/>
           Amount: ₹${escapeHtml(order.refundAmount ?? order.totalPrice)} • Refund Ref: ${escapeHtml(order.refundId || 'Processing')}
         </div>`
      : isPaidOnline
      ? `<div style="margin-top:16px; padding:12px; border:1px solid #86efac; background:#f0fdf4; border-radius:8px; font-size:13px; color:#14532d;">
           <strong>Paid Online via Razorpay</strong><br/>
           Payment ID: ${escapeHtml(order.razorpayPaymentId || 'Verified')}${order.razorpayOrderId ? ` • Razorpay Order: ${escapeHtml(order.razorpayOrderId)}` : ''}
         </div>`
      : qrInfo?.qrDataUrl
        ? `<div style="margin-top:16px; padding:14px; border:1px solid #bbf7d0; background:#f8fdf9; border-radius:10px; display:flex; align-items:center; gap:16px;">
             <img src="${qrInfo.qrDataUrl}" alt="Razorpay Payment QR" style="width:120px; height:120px; border:1px solid #dce5de; border-radius:8px; padding:4px; background:#ffffff;" />
             <div style="font-size:13px; color:#142017; line-height:1.5;">
               <div style="font-weight:700; color:#1e5235; font-size:14px;">Scan Razorpay QR to Pay Online</div>
               <div style="color:#526356;">Scan with your phone camera to pay ₹${escapeHtml(order.totalPrice)} via UPI, Cards, or Netbanking on Razorpay.</div>
               <div style="margin-top:4px; font-weight:600; color:#15803d;">${escapeHtml(qrInfo.shortUrl || '')}</div>
             </div>
           </div>`
        : `<div style="margin-top:16px; padding:12px; border:1px solid #dce5de; background:#f8faf8; border-radius:8px; font-size:13px; color:#334155;">
             <strong>Settlement Mode:</strong> Cash on Handover (Payable upon delivery or farm gate pickup)
           </div>`
  }
  <div class="footer">KrishiSetu Karnataka Direct Farm Settlement • Helpdesk: krishisetu.helpdesk@gmail.com</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  const handleRazorpaySettlement = async () => {
    if (!onPayWithRazorpay || payingOnline) return;
    setPaymentError('');
    setPayingOnline(true);
    try {
      const rzpOrder = await api.createRazorpayOrder({ orderId: order.orderId });
      const proof = await openRazorpayCheckout({
        keyId: rzpOrder.keyId,
        razorpayOrderId: rzpOrder.razorpayOrderId,
        amountPaise: rzpOrder.amountPaise,
        currency: rzpOrder.currency,
        customerName: order.customerName,
        customerEmail: order.buyerEmail,
        customerPhone: order.customerPhone,
        description: `Settlement for ${order.orderId}`
      });
      await onPayWithRazorpay({ orderId: order.orderId, ...proof });
    } catch (err) {
      setPaymentError(err?.message || 'Unable to complete Razorpay payment');
    } finally {
      setPayingOnline(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!onSubmitReview) return;
    setReviewError('');
    setSubmittingReview(true);
    try {
      await onSubmitReview(order.orderId, rating, comment);
      setReviewSaved(true);
    } catch (err) {
      setReviewError(err?.message || 'Could not submit rating');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
      style={{
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(4px)',
        overscrollBehavior: 'contain',
        zIndex: 1080,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submittingReview) {
          onClose();
        }
      }}
    >
      <div
        className="modal-surface w-100 overflow-hidden"
        style={{ maxWidth: '640px', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
      >
        <div
          className="d-flex justify-content-between align-items-center gap-2 px-4 py-3 border-bottom"
          style={{ borderColor: 'var(--glass-border-darker)' }}
        >
          <div className="d-flex align-items-center gap-2">
            <Receipt size={20} className="text-success" />
            <div>
              <h5 className="fw-bold mb-0 fs-6" style={{ color: 'var(--color-primary-dark)' }}>
                {t.trackInvoiceTitle} • {order.orderId}
              </h5>
              <div className="small text-muted">{order.orderDate}</div>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-sm btn-glass-outline d-inline-flex align-items-center gap-1"
              onClick={handlePrintReceipt}
            >
              <Printer size={14} />
              <span className="d-none d-sm-inline">{t.printInvoiceBtn}</span>
            </button>
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              disabled={submittingReview}
              aria-label={t.cancelBtn}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-auto" style={{ overscrollBehavior: 'contain' }}>
          {/* Delivery Timeline */}
          <div className="mb-4">
            <h6 className="small fw-bold text-uppercase text-muted mb-3">{t.deliveryTimelineTitle}</h6>
            {isCancelled ? (
              <div className="d-flex flex-column gap-2">
                <div className="p-3 rounded-3 border border-danger border-opacity-50 bg-danger bg-opacity-10 small">
                  <div className="fw-bold text-danger d-flex align-items-center gap-2 mb-1">
                    <Ban size={16} />
                    <span>{t.statusCancelled}</span>
                  </div>
                  <div className="text-muted">
                    {order.cancelledBy === 'seller' ? t.cancelledBySeller : t.cancelledByBuyer}
                    {order.cancellationReason ? ` • ${order.cancellationReason}` : ''}
                    {order.cancelledAt ? ` (${order.cancelledAt})` : ''}
                  </div>
                </div>
                {isRefunded && (
                  <div className="p-3 rounded-3 border border-success border-opacity-50 bg-success bg-opacity-10 small">
                    <div className="fw-bold text-success d-flex align-items-center gap-2 mb-1">
                      {isRefundProcessed ? <Check size={16} /> : <Clock size={15} />}
                      <span>
                        {isRefundProcessed
                          ? t.refundSuccessHeadline || 'Refund Successful — Processed by Razorpay'
                          : t.refundHeadline || 'Your cash will be refunded within 24 hours.'}
                      </span>
                    </div>
                    <div className="text-muted">
                      ₹{Number(order.refundAmount ?? order.totalPrice ?? 0).toFixed(2)} • {t.refundRefLabel || 'Refund Ref:'}{' '}
                      <strong>{order.refundId || 'Initiated'}</strong>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="row g-2">
                {steps.map(({ key, label, time, Icon }, idx) => {
                  const done = idx <= stageIndex;
                  const active = idx === stageIndex;
                  return (
                    <div key={key} className="col-6 col-sm-3">
                      <div
                        className={`p-2 rounded-3 text-center h-100 ${
                          done ? 'border border-success border-opacity-50 bg-success bg-opacity-10' : 'modal-surface-muted'
                        }`}
                      >
                        <div
                          className={`mx-auto mb-1 rounded-circle d-inline-flex align-items-center justify-content-center ${
                            done ? 'bg-success text-white' : 'bg-secondary bg-opacity-25 text-muted'
                          }`}
                          style={{ width: 28, height: 28 }}
                        >
                          <Icon size={14} />
                        </div>
                        <div className={`small fw-semibold ${active ? 'text-success' : ''}`} style={{ fontSize: '0.75rem' }}>
                          {label}
                        </div>
                        {time && (
                          <div className="text-muted" style={{ fontSize: '0.68rem' }}>
                            {time}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Order Invoice Breakdown */}
          <div className="modal-surface-muted p-3 rounded-3 small mb-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <strong className="text-capitalize">
                {localizeCrop(order.cropName, language)} ({order.quantity} {localizeUnit(order.unit, language)})
              </strong>
              <span className="fw-bold text-success fs-6">₹{order.totalPrice}</span>
            </div>
            <div className="text-muted d-flex align-items-start gap-1">
              <MapPin size={14} className="text-success flex-shrink-0 mt-1" />
              <span>{order.customerName} • {order.customerAddress}</span>
            </div>
          </div>

          {/* Payment status / Razorpay Checkout / Cash on Handover summary */}
          {!isCancelled && (
            <div className="mb-3">
              {isPaidOnline ? (
                <div className="modal-surface-muted p-3 rounded-3 border border-success border-opacity-50 small">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="fw-bold text-success d-flex align-items-center gap-2">
                      <CreditCard size={16} />
                      <span>{t.razorpayPaidBadge}</span>
                    </span>
                    <strong className="text-success fs-6">₹{Number(order.totalPrice || 0).toFixed(2)}</strong>
                  </div>
                  {order.razorpayPaymentId && (
                    <div className="d-flex justify-content-between mt-1">
                      <span className="text-muted">{t.razorpayRefLabel}</span>
                      <span className="fw-semibold">{order.razorpayPaymentId}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {razorpayConfigured ? (
                    <RazorpayQrCard
                      orderId={order.orderId}
                      amount={order.totalPrice}
                      compact
                      onQrReady={setInvoiceQr}
                      t={t}
                    />
                  ) : (
                    <div className="modal-surface-muted p-3 rounded-3 small">
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <span className="fw-semibold text-success d-flex align-items-center gap-2">
                          <Wallet size={15} />
                          <span>{t.codOptionTitle}</span>
                        </span>
                        <strong className="text-success fs-6">₹{Number(order.totalPrice || 0).toFixed(2)}</strong>
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {t.codOptionDesc}
                      </div>
                    </div>
                  )}

                  {razorpayConfigured && canReview && (
                    <div>
                      <button
                        type="button"
                        className="btn btn-glass-primary w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold"
                        onClick={handleRazorpaySettlement}
                        disabled={payingOnline}
                      >
                        <CreditCard size={16} />
                        <span>
                          {payingOnline
                            ? t.razorpayProcessingBtn
                            : `${t.payNowRazorpayBtn} (₹${Number(order.totalPrice || 0).toFixed(2)})`}
                        </span>
                      </button>
                      {paymentError && <div className="text-danger small mt-1">{paymentError}</div>}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Buyer Rating Box after Delivery */}
          {canReview && order.status === 'completed' && (
            <div className="modal-surface-muted p-3 rounded-3">
              <h6 className="small fw-bold mb-2 d-flex align-items-center gap-1" style={{ color: 'var(--color-primary-dark)' }}>
                <Star size={15} className="text-warning" fill="currentColor" />
                <span>{order.review ? t.yourReviewTitle : t.rateGrowerTitle}</span>
              </h6>

              <form onSubmit={handleReviewSubmit}>
                <div className="d-flex align-items-center gap-1 mb-2">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= (hoverRating || rating);
                    return (
                      <button
                        key={star}
                        type="button"
                        className="btn btn-link p-0 border-0"
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(star)}
                        aria-label={`${star} stars`}
                      >
                        <Star
                          size={22}
                          className={active ? 'text-warning' : 'text-muted'}
                          fill={active ? 'currentColor' : 'none'}
                        />
                      </button>
                    );
                  })}
                  <span className="small text-muted ms-2 fw-semibold">{rating} / 5</span>
                </div>

                <textarea
                  rows={2}
                  className="form-control form-control-sm glass-input mb-2"
                  placeholder={t.reviewPlaceholder}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={submittingReview}
                />

                {reviewError && <div className="text-danger small mb-2">{reviewError}</div>}
                {reviewSaved && <div className="text-success small fw-semibold mb-2">{t.reviewSavedMsg}</div>}

                <div className="d-flex justify-content-end">
                  <button
                    type="submit"
                    className="btn btn-sm btn-glass-primary"
                    disabled={submittingReview}
                  >
                    {submittingReview ? t.savingReviewBtn : order.review ? t.updateReviewBtn : t.submitReviewBtn}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Shared action cell buttons for a buyer's purchase row.
 */
export const BuyerOrderActions = ({ order, onOpenDetails, onRequestCancel, t }) => {
  const canCancel = order.status === 'pending' || order.status === 'confirmed';
  const canRate = order.status === 'completed';

  return (
    <div className="d-flex flex-wrap gap-1 align-items-center">
      <button
        type="button"
        className="btn btn-glass-outline btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
        onClick={() => onOpenDetails(order)}
      >
        <Receipt size={13} />
        <span>{t.trackInvoiceBtn}</span>
      </button>

      {canCancel && (
        <button
          type="button"
          className="btn btn-outline-danger btn-sm py-1 px-2"
          onClick={() => onRequestCancel(order)}
        >
          {t.cancelOrderBtn}
        </button>
      )}

      {canRate && (
        <button
          type="button"
          className={`btn btn-sm py-1 px-2 d-inline-flex align-items-center gap-1 ${
            order.review ? 'btn-outline-success' : 'btn-glass-primary'
          }`}
          onClick={() => onOpenDetails(order)}
        >
          <Star size={12} fill={order.review ? 'currentColor' : 'none'} />
          <span>{order.review ? `${t.ratedPrefix} ${order.review.rating}/5` : t.rateOrderBtn}</span>
        </button>
      )}
    </div>
  );
};

/**
 * Shared action cell buttons for a seller's incoming sales row.
 */
export const SellerOrderActions = ({ order, onAdvanceStatus, onOpenDetails, onRequestCancel, t }) => (
  <div className="d-flex flex-wrap gap-1 align-items-center">
    {order.status === 'pending' && (
      <button
        type="button"
        className="btn btn-glass-primary btn-sm py-1 px-2"
        onClick={() => onAdvanceStatus(order.orderId, 'confirmed')}
      >
        {t.acceptBtn}
      </button>
    )}
    {order.status === 'confirmed' && (
      <button
        type="button"
        className="btn btn-success btn-sm py-1 px-2"
        onClick={() => onAdvanceStatus(order.orderId, 'out_for_delivery')}
      >
        {t.dispatchBtn}
      </button>
    )}
    {order.status === 'out_for_delivery' && (
      <button
        type="button"
        className="btn btn-success btn-sm py-1 px-2"
        onClick={() => onAdvanceStatus(order.orderId, 'completed')}
      >
        {t.markDeliveredBtn}
      </button>
    )}
    {(order.status === 'pending' || order.status === 'confirmed') && (
      <button
        type="button"
        className="btn btn-outline-danger btn-sm py-1 px-2"
        onClick={() => onRequestCancel(order)}
      >
        {t.cancelBtn}
      </button>
    )}
    <button
      type="button"
      className="btn btn-glass-outline btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
      onClick={() => onOpenDetails(order)}
    >
      <Receipt size={13} />
      <span>{t.trackInvoiceBtn}</span>
    </button>
  </div>
);

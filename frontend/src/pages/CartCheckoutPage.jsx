import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Plus, Minus, ArrowRight, ShieldCheck, CheckCircle2, ShoppingBag, CreditCard, Wallet } from 'lucide-react';
import { useApp, getEffectiveMinOrderQty } from '../context/AppContext';
import { api } from '../api/client';
import { openRazorpayCheckout } from '../utils/razorpay';
import { RazorpayQrCard } from '../components/RazorpayQrCard';

const CartQuantityControl = ({ item, onChangeQuantity }) => {
  const minQty = getEffectiveMinOrderQty(item.product);
  const [draft, setDraft] = useState(String(item.quantity));

  useEffect(() => {
    setDraft(String(item.quantity));
  }, [item.quantity]);

  const handleInputChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '');
    setDraft(raw);
    if (!raw) return;
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= minQty) {
      const clamped = Math.min(parsed, item.product.stockQuantity);
      onChangeQuantity(item.product.id, clamped);
      if (parsed > item.product.stockQuantity) {
        setDraft(String(clamped));
      }
    }
  };

  const commitDraft = () => {
    const parsed = parseInt(draft, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setDraft(String(item.quantity));
      return;
    }
    const clamped = Math.min(Math.max(minQty, parsed), item.product.stockQuantity);
    onChangeQuantity(item.product.id, clamped);
    setDraft(String(clamped));
  };

  return (
    <div className="input-group input-group-sm" style={{ width: '132px' }}>
      <button
        type="button"
        className="btn btn-glass-outline p-1 px-2"
        disabled={item.quantity <= minQty}
        title={item.quantity <= minQty ? `Minimum order is ${minQty} ${item.product.unit}` : 'Decrease quantity'}
        onClick={() => onChangeQuantity(item.product.id, item.quantity - 1)}
        aria-label="Decrease quantity"
      >
        <Minus size={12} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Quantity"
        className="form-control text-center fw-bold px-1"
        value={draft}
        onChange={handleInputChange}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft();
          }
        }}
      />
      <button
        type="button"
        className="btn btn-glass-outline p-1 px-2"
        onClick={() => onChangeQuantity(item.product.id, item.quantity + 1)}
        disabled={item.quantity >= item.product.stockQuantity}
        aria-label="Increase quantity"
      >
        <Plus size={12} />
      </button>
    </div>
  );
};

const CartQuantitySection = ({ item, onChangeQuantity, maxPrefix }) => {
  const minQty = getEffectiveMinOrderQty(item.product);
  return (
    <>
      <CartQuantityControl item={item} onChangeQuantity={onChangeQuantity} />
      <small className="text-muted d-block mt-1">
        Min {minQty} • {maxPrefix} {item.product.stockQuantity} {item.product.unit}
      </small>
      {item.quantity < minQty && (
        <button
          type="button"
          className="btn btn-link btn-sm text-danger p-0 mt-1 text-decoration-none fw-semibold"
          style={{ fontSize: '0.75rem' }}
          onClick={() => onChangeQuantity(item.product.id, minQty)}
        >
          Set min ({minQty} {item.product.unit})
        </button>
      )}
    </>
  );
};

export const CartCheckoutPage = () => {
  const { cart, updateCartQuantity, removeFromCart, placeOrder, razorpayConfig, userName, userEmail, userLocality, t } = useApp();

  const [step, setStep] = useState('cart');
  const [fulfillmentMethod, setFulfillmentMethod] = useState('delivery');
  const [paymentMethod, setPaymentMethod] = useState(() => (razorpayConfig?.configured ? 'razorpay' : 'cod'));
  const [paymentTouched, setPaymentTouched] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [formData, setFormData] = useState({
    fullName: userName || 'Ananya Nair',
    phone: '+91 98860 12345',
    address: 'Flat 402, Green Glen Layout, Bellandur',
    locality: userLocality || 'Bengaluru, Karnataka',
    notes: 'Please call on arrival; leave at apartment gate if unreachable.'
  });
  const [confirmedOrderId, setConfirmedOrderId] = useState('');
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [confirmedPayment, setConfirmedPayment] = useState({ method: 'cod', status: 'pending', paymentId: null, razorpayOrderId: null });
  const [orderError, setOrderError] = useState('');

  useEffect(() => {
    if (!paymentTouched && razorpayConfig?.configured) {
      setPaymentMethod('razorpay');
    }
  }, [razorpayConfig?.configured, paymentTouched]);

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      fullName: userName || prev.fullName,
      locality: userLocality || prev.locality,
    }));
  }, [userName, userLocality]);

  const belowMinItems = cart.filter((item) => item.quantity < getEffectiveMinOrderQty(item.product));

  const subtotal = cart.reduce((acc, item) => acc + (item.product.pricePerUnit * item.quantity), 0);
  const deliveryFee = fulfillmentMethod === 'delivery' && cart.length > 0 ? 50 : 0;
  const platformFee = 0;
  const grandTotal = subtotal + deliveryFee + platformFee;

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0 || submittingOrder) return;
    if (belowMinItems.length > 0) {
      const first = belowMinItems[0];
      setOrderError(
        `Minimum order for ${first.product.cropName} is ${getEffectiveMinOrderQty(first.product)} ${first.product.unit}.`
      );
      return;
    }
    setOrderError('');

    if (paymentMethod === 'razorpay' && !razorpayConfig?.configured) {
      setOrderError(t.razorpayUnconfiguredHint);
      return;
    }

    setSubmittingOrder(true);
    try {
      let paymentProof = {
        paymentMethod: 'cod',
        razorpayOrderId: null,
        razorpayPaymentId: null,
        razorpaySignature: null
      };

      if (paymentMethod === 'razorpay') {
        const rzpOrder = await api.createRazorpayOrder({
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity, product: i.product })),
          fulfillment: fulfillmentMethod
        });

        const proof = await openRazorpayCheckout({
          keyId: rzpOrder.keyId,
          razorpayOrderId: rzpOrder.razorpayOrderId,
          amountPaise: rzpOrder.amountPaise,
          currency: rzpOrder.currency,
          customerName: formData.fullName,
          customerEmail: userEmail,
          customerPhone: formData.phone,
          description: `KrishiSetu Order (${cart.length} item${cart.length > 1 ? 's' : ''})`
        });

        paymentProof = {
          paymentMethod: 'razorpay',
          razorpayOrderId: proof.razorpayOrderId,
          razorpayPaymentId: proof.razorpayPaymentId,
          razorpaySignature: proof.razorpaySignature
        };
      }

      const newOrderId = await placeOrder({
        items: cart,
        customerName: formData.fullName,
        customerPhone: formData.phone,
        customerAddress: `${formData.address}, ${formData.locality}`,
        fulfillment: fulfillmentMethod,
        ...paymentProof
      });

      setConfirmedOrderId(newOrderId);
      setConfirmedTotal(grandTotal);
      setConfirmedPayment({
        method: paymentProof.paymentMethod,
        status: paymentProof.paymentMethod === 'razorpay' ? 'paid' : 'pending',
        paymentId: paymentProof.razorpayPaymentId,
        razorpayOrderId: paymentProof.razorpayOrderId
      });
      setStep('confirmed');
    } catch (err) {
      setOrderError(err.message || 'Unable to place order. Please review your cart and try again.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (step === 'confirmed') {
    const paidOnline = confirmedPayment.status === 'paid';
    return (
      <div className="container py-5">
        <div className="glass-panel p-4 p-md-5 text-center mx-auto shadow-lg" style={{ maxWidth: '620px' }}>
          <div className="d-inline-flex align-items-center justify-content-center bg-white rounded-circle p-3 mx-auto mb-3 text-success shadow-sm">
            <CheckCircle2 size={54} />
          </div>
          <h2 className="fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>{t.orderConfirmedTitle}</h2>
          <p className="text-muted mb-3">
            {t.orderConfirmedDesc1} <strong className="text-dark">{confirmedOrderId}</strong>. {t.orderConfirmedDesc2}
          </p>

          <div className="glass-card p-3 text-start small mb-3">
            <div className="d-flex justify-content-between mb-1">
              <span className="text-muted">{t.fulfillmentLabel}</span>
              <span className="fw-semibold text-capitalize">{fulfillmentMethod}</span>
            </div>
            <div className="d-flex justify-content-between mb-1">
              <span className="text-muted">{t.destinationLabel}</span>
              <span className="fw-semibold">{formData.address}, {formData.locality}</span>
            </div>
            <div className="d-flex justify-content-between">
              <span className="text-muted">{t.paymentLabel}</span>
              <span className="fw-semibold text-success">
                {paidOnline ? t.razorpayMethodDesc : t.paymentMethodDesc}
              </span>
            </div>
          </div>

          <div className="mb-4">
            {paidOnline ? (
              <div className="modal-surface-muted p-3 rounded-3 text-start border border-success border-opacity-50">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="fw-bold text-success d-flex align-items-center gap-2">
                    <CreditCard size={17} />
                    <span>{t.razorpayPaidBadge}</span>
                  </span>
                  <strong className="text-success fs-5">₹{Number(confirmedTotal || 0).toFixed(2)}</strong>
                </div>
                {confirmedPayment.paymentId && (
                  <div className="d-flex justify-content-between small mb-1">
                    <span className="text-muted">{t.razorpayRefLabel}</span>
                    <span className="fw-semibold">{confirmedPayment.paymentId}</span>
                  </div>
                )}
                {confirmedPayment.razorpayOrderId && (
                  <div className="d-flex justify-content-between small">
                    <span className="text-muted">{t.razorpayOrderRefLabel}</span>
                    <span className="fw-semibold">{confirmedPayment.razorpayOrderId}</span>
                  </div>
                )}
              </div>
            ) : razorpayConfig?.configured ? (
              <RazorpayQrCard orderId={confirmedOrderId} amount={confirmedTotal} t={t} />
            ) : (
              <div className="modal-surface-muted p-3 rounded-3 text-start border border-success border-opacity-25">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <span className="fw-bold text-success d-flex align-items-center gap-2">
                    <Wallet size={17} />
                    <span>{t.codOptionTitle}</span>
                  </span>
                  <strong className="text-success fs-5">₹{Number(confirmedTotal || 0).toFixed(2)}</strong>
                </div>
                <p className="text-muted small mb-0">{t.codOptionDesc}</p>
              </div>
            )}
          </div>

          <div className="d-flex flex-wrap gap-2 justify-content-center">
            <Link to="/orders" className="btn btn-glass-primary">
              {t.viewMyOrdersBtn}
            </Link>
            <Link to="/buy" className="btn btn-glass-outline">
              {t.continueShopping}
            </Link>
            <Link to="/market-prices" className="btn btn-glass-outline">
              {t.liveRadarBtn}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-3 py-md-4">
      {/* Title */}
      <div className="glass-panel p-3 p-md-4 mb-3 mb-md-4">
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
          <div>
            <h1 className="h4 h3-md fw-bold mb-1" style={{ color: 'var(--color-primary-dark)' }}>
              {step === 'cart' ? t.cartTitle : t.checkoutTitle}
            </h1>
            <p className="text-muted small mb-0">
              {step === 'cart' ? t.cartSub : t.checkoutSub}
            </p>
          </div>
          <div className="d-flex align-items-center gap-2 small fw-semibold">
            <span className={step === 'cart' ? 'text-success' : 'text-muted'}>{t.step1Cart}</span>
            <ArrowRight size={14} className="text-muted" />
            <span className={step === 'checkout' ? 'text-success' : 'text-muted'}>{t.step2Checkout}</span>
          </div>
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="glass-panel p-5 text-center my-4">
          <ShoppingBag size={48} className="text-muted mx-auto mb-3" />
          <h4 className="fw-bold" style={{ color: 'var(--color-primary-dark)' }}>{t.cartEmptyTitle}</h4>
          <p className="text-muted small mb-4">{t.cartEmptyDesc}</p>
          <div className="d-flex flex-wrap gap-2 justify-content-center">
            <Link to="/buy" className="btn btn-glass-primary">
              {t.browseProduceBtn}
            </Link>
            <Link to="/orders" className="btn btn-glass-outline">
              {t.viewMyOrdersBtn}
            </Link>
          </div>
        </div>
      ) : (
        <div className="row g-4">
          {/* Main Column */}
          <div className="col-lg-8">
            {step === 'cart' ? (
              <div className="glass-panel p-3 p-md-4">
                {/* Mobile Stacked Cart Cards (No Horizontal Scroll) */}
                <div className="d-md-none d-flex flex-column gap-3">
                  {cart.map((item) => (
                    <div key={item.product.id} className="glass-card p-3">
                      <div className="d-flex align-items-start gap-3">
                        <img
                          src={item.product.imageUrl}
                          alt={item.product.cropName}
                          className="rounded flex-shrink-0"
                          style={{ width: '56px', height: '56px', objectFit: 'cover' }}
                        />
                        <div className="flex-grow-1 min-w-0">
                          <h6 className="fw-bold mb-0 text-dark text-truncate">{item.product.cropName}</h6>
                          <small className="text-muted d-block text-truncate">{t.growerPrefix} {item.product.farmerName}</small>
                          <div className="small text-muted text-truncate">{item.product.farmerLocality}</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-link text-danger p-1 flex-shrink-0"
                          aria-label={`Remove ${item.product.cropName}`}
                          onClick={() => removeFromCart(item.product.id)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>

                      <div className="d-flex justify-content-between align-items-center mt-3 pt-2 border-top gap-2 flex-wrap">
                        <div>
                          <div className="small text-muted">
                            ₹{item.product.pricePerUnit} / {item.product.unit}
                          </div>
                          <div className="fw-bold text-success fs-5">
                            ₹{item.product.pricePerUnit * item.quantity}
                          </div>
                        </div>
                        <div className="text-end">
                          <CartQuantitySection
                            item={item}
                            onChangeQuantity={updateCartQuantity}
                            maxPrefix={t.maxPrefix}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Cart Table */}
                <div className="table-responsive d-none d-md-block">
                  <table className="table table-glass align-middle mb-0">
                    <thead>
                      <tr>
                        <th>{t.colProduceFarmer}</th>
                        <th>{t.colFarmPrice}</th>
                        <th style={{ width: '140px' }}>{t.colQuantity}</th>
                        <th>{t.colSubtotal}</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item) => (
                        <tr key={item.product.id}>
                          <td>
                            <div className="d-flex align-items-center gap-3">
                              <img
                                src={item.product.imageUrl}
                                alt={item.product.cropName}
                                className="rounded"
                                style={{ width: '54px', height: '54px', objectFit: 'cover' }}
                              />
                              <div>
                                <h6 className="fw-bold mb-0 text-dark">{item.product.cropName}</h6>
                                <small className="text-muted">{t.growerPrefix} {item.product.farmerName}</small>
                                <div className="small text-muted">{item.product.farmerLocality}</div>
                              </div>
                            </div>
                          </td>
                          <td className="fw-semibold text-nowrap">
                            ₹{item.product.pricePerUnit} <span className="text-muted small">/{item.product.unit}</span>
                          </td>
                          <td>
                            <CartQuantitySection
                              item={item}
                              onChangeQuantity={updateCartQuantity}
                              maxPrefix={t.maxPrefix}
                            />
                          </td>
                          <td className="fw-bold text-success">
                            ₹{item.product.pricePerUnit * item.quantity}
                          </td>
                          <td>
                            <button
                              className="btn btn-link text-danger p-0"
                              onClick={() => removeFromCart(item.product.id)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="d-grid gap-2 d-md-flex justify-content-md-between align-items-md-center pt-3 border-top mt-3">
                  <Link to="/buy" className="btn btn-glass-outline btn-sm py-2 py-md-1">
                    {t.addMoreProduce}
                  </Link>
                  <button
                    className="btn btn-glass-primary py-2"
                    disabled={belowMinItems.length > 0}
                    onClick={() => setStep('checkout')}
                  >
                    {t.proceedCheckout}
                  </button>
                </div>
              </div>
            ) : (
              /* Checkout Form */
              <div className="glass-panel p-3 p-md-4">
                <h5 className="fw-bold mb-3 border-bottom pb-2" style={{ color: 'var(--color-primary-dark)' }}>
                  {t.deliveryCoordsTitle}
                </h5>
                <form onSubmit={handlePlaceOrder}>
                  <div className="row g-3">
                    <div className="col-12 mb-2">
                      <label className="form-label small fw-semibold text-muted">{t.fulfillmentMethodLabel}</label>
                      <div className="d-flex flex-column flex-sm-row gap-3">
                        <div className={`flex-fill glass-card p-3 ${fulfillmentMethod === 'delivery' ? 'border-success' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setFulfillmentMethod('delivery')}>
                          <div className="form-check">
                            <input
                              type="radio"
                              className="form-check-input"
                              name="fulfillment"
                              checked={fulfillmentMethod === 'delivery'}
                              onChange={() => setFulfillmentMethod('delivery')}
                            />
                            <label className="form-check-label fw-bold">
                              {t.clusterDeliveryTitle}
                            </label>
                            <div className="small text-muted">{t.clusterDeliveryDesc}</div>
                          </div>
                        </div>

                        <div className={`flex-fill glass-card p-3 ${fulfillmentMethod === 'pickup' ? 'border-success' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setFulfillmentMethod('pickup')}>
                          <div className="form-check">
                            <input
                              type="radio"
                              className="form-check-input"
                              name="fulfillment"
                              checked={fulfillmentMethod === 'pickup'}
                              onChange={() => setFulfillmentMethod('pickup')}
                            />
                            <label className="form-check-label fw-bold">
                              {t.selfPickupTitle}
                            </label>
                            <div className="small text-muted">{t.selfPickupDesc}</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">{t.recipientNameReq}</label>
                      <input
                        type="text"
                        required
                        className="form-control glass-input"
                        value={formData.fullName}
                        onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">{t.contactPhoneReq}</label>
                      <input
                        type="text"
                        required
                        className="form-control glass-input"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      />
                    </div>

                    <div className="col-12">
                      <label className="form-label small fw-semibold">{t.deliveryAddressReq}</label>
                      <input
                        type="text"
                        required
                        className="form-control glass-input"
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">{t.cityDistrictReq}</label>
                      <input
                        type="text"
                        required
                        className="form-control glass-input"
                        value={formData.locality}
                        onChange={(e) => setFormData({ ...formData, locality: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">{t.specialNotesLabel}</label>
                      <input
                        type="text"
                        className="form-control glass-input"
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      />
                    </div>

                    <div className="col-12 mt-4">
                      <label className="form-label small fw-semibold text-muted">{t.paymentMethodLabel}</label>
                      <div className="d-flex flex-column flex-sm-row gap-3">
                        <div
                          className={`flex-fill glass-card p-3 ${paymentMethod === 'razorpay' ? 'border-success' : ''}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setPaymentTouched(true);
                            setPaymentMethod('razorpay');
                          }}
                        >
                          <div className="form-check">
                            <input
                              type="radio"
                              className="form-check-input"
                              name="paymentMethod"
                              checked={paymentMethod === 'razorpay'}
                              onChange={() => {
                                setPaymentTouched(true);
                                setPaymentMethod('razorpay');
                              }}
                            />
                            <label className="form-check-label fw-bold d-flex align-items-center justify-content-between gap-2">
                              <span className="d-inline-flex align-items-center gap-1">
                                <CreditCard size={15} className="text-success" />
                                <span>{t.razorpayOptionTitle}</span>
                              </span>
                              <span
                                className={`badge ${
                                  razorpayConfig?.configured
                                    ? 'bg-success bg-opacity-10 text-success border border-success border-opacity-25'
                                    : 'bg-warning bg-opacity-10 text-warning border border-warning border-opacity-25'
                                }`}
                                style={{ fontSize: '0.7rem' }}
                              >
                                {razorpayConfig?.configured ? t.razorpayReadyBadge : t.razorpayKeysNeededBadge}
                              </span>
                            </label>
                            <div className="small text-muted mt-1">{t.razorpayOptionDesc}</div>
                          </div>
                        </div>

                        <div
                          className={`flex-fill glass-card p-3 ${paymentMethod === 'cod' ? 'border-success' : ''}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setPaymentTouched(true);
                            setPaymentMethod('cod');
                          }}
                        >
                          <div className="form-check">
                            <input
                              type="radio"
                              className="form-check-input"
                              name="paymentMethod"
                              checked={paymentMethod === 'cod'}
                              onChange={() => {
                                setPaymentTouched(true);
                                setPaymentMethod('cod');
                              }}
                            />
                            <label className="form-check-label fw-bold d-flex align-items-center gap-1">
                              <Wallet size={15} className="text-success" />
                              <span>{t.codOptionTitle}</span>
                            </label>
                            <div className="small text-muted mt-1">{t.codOptionDesc}</div>
                          </div>
                        </div>
                      </div>

                      {paymentMethod === 'razorpay' && !razorpayConfig?.configured && (
                        <div className="alert alert-warning py-2 small mt-2 mb-0">
                          {t.razorpayUnconfiguredHint}
                        </div>
                      )}
                    </div>

                    {orderError && (
                      <div className="col-12">
                        <div className="alert alert-danger py-2 small mb-0" role="alert">
                          {orderError}
                        </div>
                      </div>
                    )}

                    <div className="col-12 mt-4 d-flex flex-wrap justify-content-between gap-2">
                      <button
                        type="button"
                        className="btn btn-glass-outline"
                        disabled={submittingOrder}
                        onClick={() => setStep('cart')}
                      >
                        {t.backToCart}
                      </button>
                      <button
                        type="submit"
                        disabled={submittingOrder || (paymentMethod === 'razorpay' && !razorpayConfig?.configured)}
                        className="btn btn-glass-primary px-4 fw-semibold"
                      >
                        {submittingOrder
                          ? t.razorpayProcessingBtn
                          : paymentMethod === 'razorpay'
                            ? `${t.razorpayPayBtn} (₹${grandTotal})`
                            : `${t.placeOrderBtn} (₹${grandTotal})`}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Right Order Summary Column */}
          <div className="col-lg-4">
            <div className="glass-panel p-3 p-md-4 sticky-top" style={{ top: '80px' }}>
              <h5 className="fw-bold mb-3 border-bottom pb-2" style={{ color: 'var(--color-primary-dark)' }}>
                {t.orderSummaryTitle}
              </h5>

              <div className="d-flex flex-column gap-2 mb-3">
                <div className="d-flex justify-content-between">
                  <span className="text-muted">{t.produceSubtotal}</span>
                  <span className="fw-semibold">₹{subtotal}</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-muted">{t.karnatakaDelivery}</span>
                  <span className="fw-semibold">{deliveryFee === 0 ? t.freeLabel : `₹${deliveryFee}`}</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-muted">{t.intermediaryComm}</span>
                  <span className="fw-semibold text-success">{t.zeroBrokerage}</span>
                </div>
              </div>

              <div className="d-flex justify-content-between align-items-center pt-3 border-top mb-4">
                <span className="h5 fw-bold mb-0">{t.totalAmountLabel}</span>
                <span className="h4 fw-bold text-success mb-0">₹{grandTotal}</span>
              </div>

              <div className="p-3 bg-white bg-opacity-80 rounded-3 border shadow-sm">
                <div className="d-flex align-items-start gap-2">
                  <ShieldCheck size={20} className="text-success flex-shrink-0 mt-1" />
                  <div className="small">
                    <strong>{t.producerMarginBold}</strong> {t.producerMarginDesc}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

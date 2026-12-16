import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Plus, Minus, ArrowRight, ShieldCheck, CheckCircle2, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UpiQrCard } from '../components/UpiQrCard';

export const CartCheckoutPage = () => {
  const { cart, updateCartQuantity, removeFromCart, placeOrder, userName, userLocality, t } = useApp();

  const [step, setStep] = useState('cart');
  const [fulfillmentMethod, setFulfillmentMethod] = useState('delivery');
  const [formData, setFormData] = useState({
    fullName: userName || 'Ananya Nair',
    phone: '+91 98860 12345',
    address: 'Flat 402, Green Glen Layout, Bellandur',
    locality: userLocality || 'Bengaluru, Karnataka',
    notes: 'Please call on arrival; leave at apartment gate if unreachable.'
  });
  const [confirmedOrderId, setConfirmedOrderId] = useState('');
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [orderError, setOrderError] = useState('');

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      fullName: userName || prev.fullName,
      locality: userLocality || prev.locality,
    }));
  }, [userName, userLocality]);

  const subtotal = cart.reduce((acc, item) => acc + (item.product.pricePerUnit * item.quantity), 0);
  const deliveryFee = fulfillmentMethod === 'delivery' && cart.length > 0 ? 50 : 0;
  const platformFee = 0;
  const grandTotal = subtotal + deliveryFee + platformFee;

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setOrderError('');

    try {
      const newOrderId = await placeOrder({
        items: cart,
        customerName: formData.fullName,
        customerPhone: formData.phone,
        customerAddress: `${formData.address}, ${formData.locality}`,
        fulfillment: fulfillmentMethod,
      });

      setConfirmedOrderId(newOrderId);
      setConfirmedTotal(grandTotal);
      setStep('confirmed');
    } catch (err) {
      setOrderError(err.message || 'Unable to place order. Please review your cart and try again.');
    }
  };

  if (step === 'confirmed') {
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
              <span className="fw-semibold text-success">{t.paymentMethodDesc}</span>
            </div>
          </div>

          <div className="mb-4">
            <UpiQrCard orderId={confirmedOrderId} amount={confirmedTotal} t={t} />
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
                <div className="table-responsive">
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
                            <div className="input-group input-group-sm" style={{ width: '110px' }}>
                              <button
                                className="btn btn-glass-outline p-1"
                                onClick={() => updateCartQuantity(item.product.id, item.quantity - 1)}
                              >
                                <Minus size={12} />
                              </button>
                              <input
                                type="text"
                                readOnly
                                className="form-control text-center fw-bold bg-white"
                                value={item.quantity}
                              />
                              <button
                                className="btn btn-glass-outline p-1"
                                onClick={() => updateCartQuantity(item.product.id, item.quantity + 1)}
                                disabled={item.quantity >= item.product.stockQuantity}
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                            <small className="text-muted d-block mt-1">
                              {t.maxPrefix} {item.product.stockQuantity} {item.product.unit}
                            </small>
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

                <div className="d-flex flex-wrap justify-content-between align-items-center pt-3 border-top mt-3 gap-2">
                  <Link to="/buy" className="btn btn-glass-outline btn-sm">
                    {t.addMoreProduce}
                  </Link>
                  <button
                    className="btn btn-glass-primary"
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
                      <div className="p-3 bg-white bg-opacity-70 rounded border d-flex align-items-center justify-content-between gap-2">
                        <div>
                          <div className="fw-semibold">{t.directSettlementTitle}</div>
                          <small className="text-muted">{t.directSettlementDesc}</small>
                        </div>
                        <span className="small fw-semibold text-success">{t.zeroCommissionBadge}</span>
                      </div>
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
                        onClick={() => setStep('cart')}
                      >
                        {t.backToCart}
                      </button>
                      <button type="submit" className="btn btn-glass-primary px-4 fw-semibold">
                        {t.placeOrderBtn} (₹{grandTotal})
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

import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Package, ShoppingBag, Clock, Store, Sprout } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { localizeCrop } from '../data/translations';
import { CancelOrderModal, OrderStatusCell } from '../components/CancelOrderModal';
import {
  OrderTrackingModal,
  BuyerOrderActions,
  SellerOrderActions
} from '../components/OrderTrackingModal';
import {
  MobileBuyerOrderCardList,
  MobileSellerOrderCardList
} from '../components/MobileOrderCards';

export const OrdersPage = () => {
  const {
    farmerOrders,
    products,
    userId,
    userName,
    userEmail,
    updateOrderStatus,
    cancelOrder,
    submitOrderReview,
    razorpayConfig,
    markOrderPaidWithRazorpay,
    t,
    language
  } = useApp();

  const [searchParams] = useSearchParams();
  const [cancelTarget, setCancelTarget] = useState(null);
  const [trackingTarget, setTrackingTarget] = useState(null);
  const myProducts = products.filter((p) => p.farmerId === userId);

  const myPurchases = farmerOrders.filter(
    (o) => o.buyerId === userId || (o.buyerEmail && o.buyerEmail === userEmail)
  );
  const mySalesOrders = farmerOrders.filter(
    (o) => o.sellerId === userId || (o.productId && myProducts.some((p) => p.id === o.productId))
  );

  const initialTab =
    searchParams.get('tab') === 'sales'
      ? 'sales'
      : myPurchases.length === 0 && mySalesOrders.length > 0
        ? 'sales'
        : 'purchases';

  const [activeTab, setActiveTab] = useState(initialTab);

  return (
    <div className="container py-3 py-md-4">
      {/* Page Header */}
      <div className="glass-panel p-3 p-md-4 mb-3 mb-md-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <h1 className="h4 h3-md fw-bold mb-1 d-flex align-items-center gap-2" style={{ color: 'var(--color-primary-dark)' }}>
              <Package size={24} className="text-success" />
              <span>{t.ordersPageTitle}</span>
            </h1>
            <p className="text-muted small mb-0">
              {userName || 'KrishiSetu Member'} • {userEmail} — {t.ordersPageSub}
            </p>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <Link to="/buy" className="btn btn-sm btn-glass-outline d-flex align-items-center gap-1">
              <Store size={15} /> {t.navBuy}
            </Link>
            <Link to="/sell" className="btn btn-sm btn-glass-primary d-flex align-items-center gap-1">
              <Sprout size={15} /> {t.navSell}
            </Link>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="d-flex flex-wrap gap-2 pt-3 mt-3 border-top" style={{ borderColor: 'var(--glass-border-darker)' }}>
          <button
            type="button"
            className={`btn btn-sm d-flex align-items-center gap-2 ${
              activeTab === 'purchases' ? 'btn-glass-primary' : 'btn-glass-outline'
            }`}
            onClick={() => setActiveTab('purchases')}
          >
            <ShoppingBag size={14} />
            <span>{t.myPurchasesTitle} ({myPurchases.length})</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm d-flex align-items-center gap-2 ${
              activeTab === 'sales' ? 'btn-glass-primary' : 'btn-glass-outline'
            }`}
            onClick={() => setActiveTab('sales')}
          >
            <Clock size={14} />
            <span>{t.incomingSalesTitle} ({mySalesOrders.length})</span>
          </button>
        </div>
      </div>

      {/* Tab 1: My Purchases */}
      {activeTab === 'purchases' && (
        <div className="glass-panel p-3 p-md-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
              {t.myPurchasesTitle} ({myPurchases.length})
            </h5>
            <small className="text-muted">{t.myPurchasesSub}</small>
          </div>

          {myPurchases.length === 0 ? (
            <div className="text-center py-5">
              <ShoppingBag size={42} className="text-muted mx-auto mb-3" />
              <p className="text-muted small mb-3">{t.noPurchasesYet}</p>
              <Link to="/buy" className="btn btn-sm btn-glass-primary">
                {t.browseProduceBtn}
              </Link>
            </div>
          ) : (
            <>
              <div className="d-md-none">
                <MobileBuyerOrderCardList
                  orders={myPurchases}
                  onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: true })}
                  onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'buyer' })}
                  t={t}
                  language={language}
                />
              </div>
              <div className="table-responsive d-none d-md-block">
                <table className="table table-glass align-middle mb-0">
                  <thead>
                    <tr>
                      <th>{t.colOrderRef}</th>
                      <th>{t.colProduce}</th>
                      <th>{t.colTotal}</th>
                      <th>{t.colDestination}</th>
                      <th>{t.colStatus}</th>
                      <th>{t.colAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myPurchases.map((order) => (
                      <tr key={order.orderId}>
                        <td className="text-nowrap">
                          <span className="fw-bold text-dark">{order.orderId}</span>
                          <div className="small text-muted">{order.orderDate}</div>
                        </td>
                        <td>
                          <span className="fw-bold text-nowrap">{localizeCrop(order.cropName, language)}</span>
                          <div className="small text-muted">{order.quantity} {order.unit}</div>
                        </td>
                        <td className="fw-bold text-success text-nowrap">
                          ₹{order.totalPrice}
                        </td>
                        <td className="small text-muted" style={{ maxWidth: '240px' }}>
                          {order.customerAddress}
                        </td>
                        <td>
                          <OrderStatusCell order={order} t={t} />
                        </td>
                        <td className="text-nowrap">
                          <BuyerOrderActions
                            order={order}
                            onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: true })}
                            onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'buyer' })}
                            t={t}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Incoming Sales Orders */}
      {activeTab === 'sales' && (
        <div className="glass-panel p-3 p-md-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
              {t.incomingSalesTitle} ({mySalesOrders.length})
            </h5>
            <small className="text-muted">{t.reviewAdvanceSub}</small>
          </div>

          {mySalesOrders.length === 0 ? (
            <div className="text-center py-5">
              <Package size={42} className="text-muted mx-auto mb-3" />
              <p className="text-muted small mb-3">{t.noIncomingSales}</p>
              <Link to="/sell" className="btn btn-sm btn-glass-primary">
                {t.publishCropBtn}
              </Link>
            </div>
          ) : (
            <>
              <div className="d-md-none">
                <MobileSellerOrderCardList
                  orders={mySalesOrders}
                  onAdvanceStatus={updateOrderStatus}
                  onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: false })}
                  onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'seller' })}
                  t={t}
                  language={language}
                />
              </div>
              <div className="table-responsive d-none d-md-block">
                <table className="table table-glass align-middle mb-0">
                  <thead>
                    <tr>
                      <th>{t.colOrderRef}</th>
                      <th>{t.colCustomer}</th>
                      <th>{t.colProduce}</th>
                      <th>{t.colTotal}</th>
                      <th>{t.colStatus}</th>
                      <th>{t.colAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mySalesOrders.map((order) => (
                      <tr key={order.orderId}>
                        <td className="text-nowrap">
                          <span className="fw-bold text-dark">{order.orderId}</span>
                          <div className="small text-muted">{order.orderDate}</div>
                        </td>
                        <td>
                          <div className="fw-semibold text-nowrap">{order.customerName}</div>
                          <div className="small text-muted">{order.customerPhone}</div>
                        </td>
                        <td>
                          <span className="fw-bold text-nowrap">{localizeCrop(order.cropName, language)}</span>
                          <div className="small text-muted">{order.quantity} {order.unit}</div>
                        </td>
                        <td className="fw-bold text-success text-nowrap">
                          ₹{order.totalPrice}
                        </td>
                        <td>
                          <OrderStatusCell order={order} t={t} />
                        </td>
                        <td className="text-nowrap">
                          <SellerOrderActions
                            order={order}
                            onAdvanceStatus={updateOrderStatus}
                            onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: false })}
                            onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'seller' })}
                            t={t}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {cancelTarget && (
        <CancelOrderModal
          order={cancelTarget.order}
          roleContext={cancelTarget.roleContext}
          onClose={() => setCancelTarget(null)}
          onConfirm={cancelOrder}
          t={t}
          language={language}
        />
      )}

      {trackingTarget && (
        <OrderTrackingModal
          order={farmerOrders.find((o) => o.orderId === trackingTarget.order.orderId) || trackingTarget.order}
          canReview={trackingTarget.canReview}
          razorpayConfigured={Boolean(razorpayConfig?.configured)}
          onPayWithRazorpay={markOrderPaidWithRazorpay}
          onClose={() => setTrackingTarget(null)}
          onSubmitReview={submitOrderReview}
          t={t}
          language={language}
        />
      )}
    </div>
  );
};

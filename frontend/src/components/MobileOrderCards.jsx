import React from 'react';
import { localizeCrop } from '../data/translations';
import { OrderStatusCell } from './CancelOrderModal';
import { BuyerOrderActions, SellerOrderActions } from './OrderTrackingModal';

export const MobileBuyerOrderCardList = ({
  orders,
  onOpenDetails,
  onRequestCancel,
  emptyText = 'No orders yet.',
  t,
  language
}) => {
  if (!orders || orders.length === 0) {
    return <div className="text-center text-muted py-4 small">{emptyText}</div>;
  }

  return (
    <div className="d-flex flex-column gap-3">
      {orders.map((order) => (
        <div key={order.orderId} className="glass-card p-3">
          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
            <div>
              <div className="fw-bold text-dark">{order.orderId}</div>
              <div className="small text-muted">{order.orderDate}</div>
            </div>
            <div className="fw-bold text-success fs-5 text-nowrap">₹{order.totalPrice}</div>
          </div>

          <div className="mb-2">
            <div className="fw-bold text-dark">{localizeCrop(order.cropName, language)}</div>
            <div className="small text-muted">
              {order.quantity} {order.unit}
            </div>
          </div>

          {order.customerAddress && (
            <div className="small text-muted mb-2">{order.customerAddress}</div>
          )}

          <div className="mb-2">
            <OrderStatusCell order={order} t={t} />
          </div>

          <div className="pt-2 border-top d-flex flex-wrap gap-2">
            <BuyerOrderActions
              order={order}
              onOpenDetails={onOpenDetails}
              onRequestCancel={onRequestCancel}
              t={t}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export const MobileSellerOrderCardList = ({
  orders,
  onAdvanceStatus,
  onOpenDetails,
  onRequestCancel,
  emptyText = 'No incoming sales orders yet.',
  t,
  language
}) => {
  if (!orders || orders.length === 0) {
    return <div className="text-center text-muted py-4 small">{emptyText}</div>;
  }

  return (
    <div className="d-flex flex-column gap-3">
      {orders.map((order) => (
        <div key={order.orderId} className="glass-card p-3">
          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
            <div>
              <div className="fw-bold text-dark">{order.orderId}</div>
              <div className="small text-muted">{order.orderDate}</div>
            </div>
            <div className="fw-bold text-success fs-5 text-nowrap">₹{order.totalPrice}</div>
          </div>

          <div className="mb-2">
            <div className="fw-bold text-dark">
              {localizeCrop(order.cropName, language)} ({order.quantity} {order.unit})
            </div>
            <div className="small text-muted">
              {order.customerName} • {order.customerPhone}
            </div>
          </div>

          <div className="mb-2">
            <OrderStatusCell order={order} t={t} />
          </div>

          <div className="pt-2 border-top d-flex flex-wrap gap-2">
            <SellerOrderActions
              order={order}
              onAdvanceStatus={onAdvanceStatus}
              onOpenDetails={onOpenDetails}
              onRequestCancel={onRequestCancel}
              t={t}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

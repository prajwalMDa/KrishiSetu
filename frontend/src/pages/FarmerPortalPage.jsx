import React, { useState, useEffect } from 'react';
import { Plus, Check, Clock, ShieldCheck, AlertCircle, Edit, Archive, Package, Upload, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { localizeCategory, localizeCrop } from '../data/translations';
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
import { useModalBehavior } from '../hooks/useModalBehavior';
import { getCategoryFallbackImage } from '../utils/produceImage';

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 800;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const FarmerPortalPage = () => {
  const { products, addProduct, updateProduct, deleteProduct, farmerOrders, updateOrderStatus, cancelOrder, submitOrderReview, userId, userName, userEmail, userLocality, t, language } = useApp();
  const [activeTab, setActiveTab] = useState('inventory');
  const [editingProduct, setEditingProduct] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [trackingTarget, setTrackingTarget] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [editErrorMsg, setEditErrorMsg] = useState(null);

  useModalBehavior(Boolean(editingProduct), () => {
    setEditingProduct(null);
    setEditErrorMsg(null);
  });

  const myProducts = products.filter((p) => p.farmerId === userId);
  const mySalesOrders = farmerOrders.filter(
    (o) => o.sellerId === userId || (o.productId && myProducts.some((p) => p.id === o.productId))
  );
  const myPurchaseOrders = farmerOrders.filter(
    (o) => o.buyerId === userId || (o.buyerEmail && o.buyerEmail === userEmail)
  );

  const [formData, setFormData] = useState({
    cropName: '',
    category: 'Vegetables',
    pricePerUnit: 32,
    unit: 'kg',
    stockQuantity: 150,
    minOrderQty: 5,
    harvestDate: new Date().toISOString().split('T')[0],
    produceType: 'conventional',
    imageUrl: '',
    description: '',
    pickupLocation: userLocality || 'Karnataka, India',
    deliveryAvailable: true
  });

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      pickupLocation: userLocality || 'Karnataka, India',
    }));
  }, [userLocality]);

  const [notificationMsg, setNotificationMsg] = useState(null);

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    const price = Number(formData.pricePerUnit);
    const stock = Number(formData.stockQuantity);
    const minQty = Math.round(Number(formData.minOrderQty));

    if (!formData.cropName.trim() || !Number.isFinite(price) || price <= 0) {
      setErrorMsg('Please enter a valid crop name and price greater than ₹0.');
      return;
    }
    if (!Number.isFinite(stock) || stock <= 0) {
      setErrorMsg('Stock quantity must be greater than 0.');
      return;
    }
    if (!Number.isFinite(minQty) || minQty < 5) {
      setErrorMsg('Minimum order quantity must be at least 5.');
      return;
    }
    if (stock < minQty) {
      setErrorMsg(`Available stock (${stock}) cannot be less than minimum order quantity (${minQty}).`);
      return;
    }

    try {
      const resolvedImageUrl = formData.imageUrl.trim() || getCategoryFallbackImage(formData.category, formData.cropName);
      await addProduct({
        ...formData,
        imageUrl: resolvedImageUrl,
        pricePerUnit: price,
        stockQuantity: Math.round(stock),
        minOrderQty: minQty,
        farmerId: userId,
        farmerName: userName || 'KrishiSetu Member',
        farmerLocality: userLocality || 'Karnataka, India',
        farmerVerified: true
      });
    } catch (err) {
      setErrorMsg(err.message || 'Could not publish harvest listing.');
      return;
    }

    setNotificationMsg(`Listing "${formData.cropName}" has been published under ${userName}.`);
    setFormData((prev) => ({ ...prev, cropName: '', description: '', imageUrl: '' }));
    setActiveTab('inventory');
    setTimeout(() => setNotificationMsg(null), 3500);
  };

  const handleImageUpload = async (e, onUrlReady) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      onUrlReady(dataUrl);
    } catch {
      setErrorMsg('Could not process selected image file.');
    }
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    setEditErrorMsg(null);
    const price = Number(editingProduct.pricePerUnit);
    const stock = Number(editingProduct.stockQuantity);
    const minQty = Math.round(Number(editingProduct.minOrderQty));

    if (!Number.isFinite(price) || price <= 0) {
      setEditErrorMsg('Price per unit must be greater than ₹0.');
      return;
    }
    if (!Number.isFinite(stock) || stock <= 0) {
      setEditErrorMsg('Stock quantity must be greater than 0.');
      return;
    }
    if (!Number.isFinite(minQty) || minQty < 5) {
      setEditErrorMsg('Minimum order quantity must be at least 5.');
      return;
    }
    if (stock < minQty) {
      setEditErrorMsg(`Available stock (${stock}) cannot be less than minimum order quantity (${minQty}).`);
      return;
    }

    try {
      await updateProduct(editingProduct.id, {
        pricePerUnit: price,
        stockQuantity: Math.round(stock),
        minOrderQty: minQty,
        harvestDate: editingProduct.harvestDate,
        description: editingProduct.description,
      });
    } catch (err) {
      setEditErrorMsg(err.message || 'Could not update listing.');
      return;
    }

    setNotificationMsg(`Updated "${editingProduct.cropName}" stock & pricing.`);
    setEditingProduct(null);
    setTimeout(() => setNotificationMsg(null), 3500);
  };

  const handleArchiveProduct = (item) => {
    deleteProduct(item.id);
    setNotificationMsg(`Archived "${item.cropName}" from active Karnataka listings.`);
    setTimeout(() => setNotificationMsg(null), 3500);
  };

  return (
    <div className="container py-3 py-md-4">
      {notificationMsg && (
        <div className="glass-panel p-3 mb-3 text-dark d-flex align-items-center gap-2 border-0 shadow">
          <Check size={18} className="text-success" />
          <div className="fw-semibold small">{notificationMsg}</div>
        </div>
      )}

      {errorMsg && (
        <div className="glass-panel p-3 mb-3 text-danger d-flex align-items-center gap-2 border border-danger shadow">
          <AlertCircle size={18} />
          <div className="fw-semibold small">{errorMsg}</div>
        </div>
      )}

      {/* Producer Dashboard Header */}
      <div className="glass-panel p-3 p-md-4 mb-3 mb-md-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
              <h1 className="h4 h3-md fw-bold mb-0" style={{ color: 'var(--color-primary-dark)' }}>
                {t.portalTitle}
              </h1>
            </div>
            <p className="text-muted small mb-0">
              {t.producerLabel} <strong>{userName || 'Raghavendra Kulkarni'}</strong> • {userEmail || 'raghavendra@kolar.in'}
            </p>
          </div>

          <div className="d-flex gap-2 mt-2 mt-md-0 flex-shrink-0">
            <button
              className={`btn btn-sm ${activeTab === 'new-listing' ? 'btn-glass-primary' : 'btn-glass-outline'} d-flex align-items-center justify-content-center gap-1 px-3 text-nowrap`}
              onClick={() => setActiveTab('new-listing')}
            >
              <Plus size={15} /> {t.publishCropBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs - Horizontally Scrollable on Mobile */}
      <div className="glass-panel p-2 mb-3 mb-md-4 nav-pills-scroll gap-2">
        <button
          className={`btn btn-sm ${activeTab === 'inventory' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
          onClick={() => setActiveTab('inventory')}
        >
          <Package size={14} className="me-1 d-inline" /> {t.tabInventory} ({myProducts.length})
        </button>
        <button
          className={`btn btn-sm ${activeTab === 'orders' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
          onClick={() => setActiveTab('orders')}
        >
          <Clock size={14} className="me-1 d-inline" /> {t.tabOrders} ({mySalesOrders.filter(o => o.status === 'pending').length + myPurchaseOrders.length})
        </button>
        <button
          className={`btn btn-sm ${activeTab === 'new-listing' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
          onClick={() => setActiveTab('new-listing')}
        >
          <Plus size={14} className="me-1 d-inline" /> {t.tabAddHarvest}
        </button>
        <button
          className={`btn btn-sm ${activeTab === 'verification' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
          onClick={() => setActiveTab('verification')}
        >
          <ShieldCheck size={14} className="me-1 d-inline" /> {t.tabLandKyc}
        </button>
      </div>

      {/* TAB 1: Inventory Table (Isolated per User) */}
      {activeTab === 'inventory' && (
        <div className="glass-panel p-3 p-md-4">
          <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
              {userName}&apos;s {t.publishedProduceTitle}
            </h5>
            <small className="text-muted d-none d-sm-inline">{t.autoDecrements}</small>
          </div>

          {/* Mobile Stacked Inventory Cards */}
          <div className="d-md-none d-flex flex-column gap-3 mb-2">
            {myProducts.length === 0 ? (
              <div className="text-center text-muted py-4 small">{t.noPublishedByYou}</div>
            ) : (
              myProducts.map((item) => (
                <div key={item.id} className="glass-card p-3">
                  <div className="d-flex align-items-center gap-3 mb-2">
                    <img
                      src={item.imageUrl}
                      alt={item.cropName}
                      className="rounded flex-shrink-0"
                      style={{ width: '48px', height: '48px', objectFit: 'cover' }}
                    />
                    <div className="flex-grow-1 min-w-0">
                      <div className="fw-bold text-dark text-truncate">{localizeCrop(item.cropName, language)}</div>
                      <small className="text-muted d-block text-truncate">
                        {localizeCategory(item.category, language)} • {item.farmerLocality.split(',')[0]}
                      </small>
                    </div>
                    <div className="text-end flex-shrink-0">
                      <div className="fw-bold text-success">₹{item.pricePerUnit}/{item.unit}</div>
                      {item.stockQuantity > 0 ? (
                        <span className="small fw-semibold text-success">{t.statusAvailable}</span>
                      ) : (
                        <span className="small fw-semibold text-danger">{t.statusSoldOut}</span>
                      )}
                    </div>
                  </div>
                  <div className="d-flex justify-content-between align-items-center pt-2 border-top small">
                    <span className="text-muted">
                      Stock: <strong>{item.stockQuantity} {item.unit}</strong> • Min: <strong>{item.minOrderQty || 5}</strong>
                    </span>
                    <div className="d-flex gap-1">
                      <button
                        className="btn btn-glass-outline btn-sm py-1 px-2"
                        title={t.editListingTitle}
                        onClick={() => {
                          setEditingProduct({
                            ...item,
                            minOrderQty: item.minOrderQty ?? 5
                          });
                          setEditErrorMsg(null);
                        }}
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        className="btn btn-outline-danger btn-sm py-1 px-2"
                        title={t.archiveListingTitle}
                        onClick={() => handleArchiveProduct(item)}
                      >
                        <Archive size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="table-responsive d-none d-md-block">
            <table className="table table-glass align-middle mb-0">
              <thead>
                <tr>
                  <th>{t.colProduce}</th>
                  <th>{t.colCategory}</th>
                  <th>{t.colFarmPrice}</th>
                  <th>{t.colStock}</th>
                  <th>{t.colHarvest}</th>
                  <th>{t.colMethod}</th>
                  <th>{t.colStatus}</th>
                  <th>{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {myProducts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center text-muted py-4">
                      {t.noPublishedByYou}
                    </td>
                  </tr>
                ) : (
                  myProducts.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <img
                          src={item.imageUrl}
                          alt={item.cropName}
                          className="rounded"
                          style={{ width: '38px', height: '38px', objectFit: 'cover' }}
                        />
                        <div>
                          <div className="fw-bold text-nowrap">{localizeCrop(item.cropName, language)}</div>
                          <small className="text-muted text-nowrap">{item.farmerLocality.split(',')[0]}</small>
                        </div>
                      </div>
                    </td>
                    <td>{localizeCategory(item.category, language)}</td>
                    <td className="text-nowrap">
                      <span className="fw-bold text-success">₹{item.pricePerUnit}</span> / {item.unit}
                    </td>
                    <td className="text-nowrap">
                      <span className="fw-semibold">{item.stockQuantity}</span> {item.unit}
                      <div className="small text-muted" style={{ fontSize: '0.72rem' }}>
                        Min: {item.minOrderQty || 5} {item.unit}
                      </div>
                    </td>
                    <td className="text-nowrap">{item.harvestDate}</td>
                    <td>
                      <span className="small fw-semibold">
                        {item.produceType === 'organic' ? t.organic : t.conventional}
                      </span>
                    </td>
                    <td>
                      {item.stockQuantity > 0 ? (
                        <span className="small fw-semibold text-success">{t.statusAvailable}</span>
                      ) : (
                        <span className="small fw-semibold text-danger">{t.statusSoldOut}</span>
                      )}
                    </td>
                    <td className="text-nowrap">
                      <button
                        className="btn btn-glass-outline btn-sm py-0 px-2 me-1"
                        title={t.editListingTitle}
                        onClick={() => {
                          setEditingProduct({
                            ...item,
                            minOrderQty: item.minOrderQty ?? 5
                          });
                          setEditErrorMsg(null);
                        }}
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        className="btn btn-outline-danger btn-sm py-0 px-2"
                        title={t.archiveListingTitle}
                        onClick={() => handleArchiveProduct(item)}
                      >
                        <Archive size={13} />
                      </button>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Incoming Sales Orders & My Purchases (Isolated per User) */}
      {activeTab === 'orders' && (
        <div className="d-flex flex-column gap-4">
          {/* Section A: Incoming Orders for My Harvests */}
          <div className="glass-panel p-3 p-md-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
                {t.incomingSalesTitle} ({mySalesOrders.length})
              </h5>
              <small className="text-muted d-none d-sm-inline">{t.reviewAdvanceSub}</small>
            </div>

            <div className="d-md-none">
              <MobileSellerOrderCardList
                orders={mySalesOrders}
                onAdvanceStatus={updateOrderStatus}
                onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: false })}
                onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'seller' })}
                emptyText={t.noIncomingSales}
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
                  {mySalesOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-4">
                        {t.noIncomingSales}
                      </td>
                    </tr>
                  ) : (
                    mySalesOrders.map((order) => (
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section B: Orders I Placed as a Buyer */}
          <div className="glass-panel p-3 p-md-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
                {t.myPurchasesTitle} ({myPurchaseOrders.length})
              </h5>
              <small className="text-muted d-none d-sm-inline">{t.myPurchasesSub}</small>
            </div>

            <div className="d-md-none">
              <MobileBuyerOrderCardList
                orders={myPurchaseOrders}
                onOpenDetails={(o) => setTrackingTarget({ order: o, canReview: true })}
                onRequestCancel={(o) => setCancelTarget({ order: o, roleContext: 'buyer' })}
                emptyText={t.noPurchasesYet}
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
                    <th>{t.colStatus}</th>
                    <th>{t.colAction}</th>
                  </tr>
                </thead>
                <tbody>
                  {myPurchaseOrders.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center text-muted py-4">
                        {t.noPurchasesYet}
                      </td>
                    </tr>
                  ) : (
                    myPurchaseOrders.map((order) => (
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: New Listing Form */}
      {activeTab === 'new-listing' && (
        <div className="row g-3 g-md-4 align-items-start">
          <div className="col-lg-8">
            <div className="glass-panel p-3 p-md-4">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 border-bottom pb-2 mb-3">
                <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
                  {t.publishBatchTitle}
                </h5>
                <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">
                  Direct 0% Brokerage
                </span>
              </div>
              <form onSubmit={handleFormSubmit}>
                <div className="row g-3">
                  <div className="col-12 col-md-8">
                    <label className="form-label small fw-semibold">{t.cropNameReq}</label>
                    <input
                      type="text"
                      required
                      className="form-control glass-input"
                      placeholder={t.cropNamePlaceholder}
                      value={formData.cropName}
                      onChange={(e) => setFormData({ ...formData, cropName: e.target.value })}
                    />
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold">{t.categoryReq}</label>
                    <select
                      className="form-select glass-input"
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      <option value="Vegetables">{t.filterVegetables}</option>
                      <option value="Fruits">{t.filterFruits}</option>
                      <option value="Grains">{t.filterGrains}</option>
                      <option value="Leafy Greens">{t.filterGreens}</option>
                    </select>
                  </div>

                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-semibold">{t.priceReq}</label>
                    <input
                      type="number"
                      min="1"
                      required
                      className="form-control glass-input"
                      value={formData.pricePerUnit}
                      onChange={(e) => setFormData({ ...formData, pricePerUnit: e.target.value })}
                    />
                  </div>

                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-semibold">{t.unitReq}</label>
                    <select
                      className="form-select glass-input"
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    >
                      <option value="kg">kg (Kilogram)</option>
                      <option value="g">g (Gram)</option>
                      <option value="quintal">quintal</option>
                      <option value="piece">piece</option>
                    </select>
                  </div>

                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-semibold">{t.stockReq}</label>
                    <input
                      type="number"
                      min="5"
                      required
                      className="form-control glass-input"
                      value={formData.stockQuantity}
                      onChange={(e) => setFormData({ ...formData, stockQuantity: e.target.value })}
                    />
                  </div>

                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-semibold">Min Order Qty * (min 5)</label>
                    <input
                      type="number"
                      min="5"
                      required
                      className="form-control glass-input"
                      value={formData.minOrderQty}
                      onChange={(e) => setFormData({ ...formData, minOrderQty: e.target.value })}
                    />
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small fw-semibold">{t.harvestDateReq}</label>
                    <input
                      type="date"
                      required
                      className="form-control glass-input"
                      value={formData.harvestDate}
                      onChange={(e) => setFormData({ ...formData, harvestDate: e.target.value })}
                    />
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small fw-semibold">{t.practiceReq}</label>
                    <select
                      className="form-select glass-input"
                      value={formData.produceType}
                      onChange={(e) => setFormData({ ...formData, produceType: e.target.value })}
                    >
                      <option value="conventional">{t.practiceConv}</option>
                      <option value="organic">{t.practiceOrg}</option>
                    </select>
                  </div>

                  <div className="col-12">
                    <label className="form-label small fw-semibold">{t.imageUrlLabel}</label>
                    <div className="d-flex flex-column flex-sm-row gap-2 align-items-sm-center">
                      <input
                        type="text"
                        className="form-control glass-input flex-fill"
                        placeholder="Optional: paste crop image URL or click Upload Photo"
                        value={formData.imageUrl}
                        onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                      />
                      <label className="btn btn-glass-outline btn-sm d-inline-flex align-items-center justify-content-center gap-1 text-nowrap mb-0" style={{ cursor: 'pointer' }}>
                        <Upload size={14} /> Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="d-none"
                          onChange={(e) => handleImageUpload(e, (url) => setFormData({ ...formData, imageUrl: url }))}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small fw-semibold">{t.collectionGateLabel}</label>
                    <input
                      type="text"
                      className="form-control glass-input"
                      value={formData.pickupLocation}
                      onChange={(e) => setFormData({ ...formData, pickupLocation: e.target.value })}
                    />
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small fw-semibold">{t.descriptionLabel}</label>
                    <input
                      type="text"
                      className="form-control glass-input"
                      placeholder={t.descriptionPlaceholder}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    />
                  </div>

                  <div className="col-12 mt-3 pt-2 border-top d-flex flex-wrap justify-content-end gap-2">
                    <button
                      type="button"
                      className="btn btn-glass-outline px-3"
                      onClick={() => setActiveTab('inventory')}
                    >
                      {t.cancelBtn}
                    </button>
                    <button type="submit" className="btn btn-glass-primary px-4">
                      {t.publishCropBtn}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="glass-panel p-3 p-md-4">
              <div className="small text-uppercase fw-bold text-success mb-2" style={{ letterSpacing: '0.06em' }}>
                Live Storefront Preview
              </div>
              <div className="glass-card overflow-hidden mb-3">
                <label
                  className="position-relative d-block m-0"
                  style={{ height: '165px', backgroundColor: '#eef5ef', cursor: 'pointer' }}
                  title="Click to upload crop photo"
                >
                  <img
                    src={formData.imageUrl.trim() || getCategoryFallbackImage(formData.category, formData.cropName)}
                    alt={formData.cropName || 'Harvest Preview'}
                    className="w-100 h-100 object-fit-cover"
                    onError={(e) => {
                      e.currentTarget.src = getCategoryFallbackImage(formData.category, formData.cropName);
                    }}
                  />
                  <input
                    type="file"
                    accept="image/*"
                    className="d-none"
                    onChange={(e) => handleImageUpload(e, (url) => setFormData({ ...formData, imageUrl: url }))}
                  />
                  <span className="position-absolute top-0 start-0 m-2 badge bg-white text-dark shadow-sm">
                    {formData.produceType === 'organic' ? t.practiceOrg : t.practiceConv}
                  </span>
                </label>
                <div className="p-3">
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                    <h6 className="fw-bold mb-0 text-dark">
                      {formData.cropName.trim() || 'Fresh Harvest Batch'}
                    </h6>
                    <span className="fw-bold text-success text-nowrap">
                      ₹{formData.pricePerUnit || 0}/{formData.unit}
                    </span>
                  </div>
                  <div className="small text-muted mb-2 d-flex align-items-center gap-1">
                    <MapPin size={12} className="text-success flex-shrink-0" />
                    <span className="text-truncate">{formData.pickupLocation || userLocality || 'Karnataka'}</span>
                  </div>
                  <div className="d-flex flex-wrap gap-2 small">
                    <span className="badge bg-light text-dark border">
                      Stock: {formData.stockQuantity || 0} {formData.unit}
                    </span>
                    <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">
                      Min Order: {Math.max(5, Number(formData.minOrderQty || 5))} {formData.unit}
                    </span>
                  </div>
                </div>
              </div>
              <div className="small text-muted bg-white bg-opacity-75 p-2 px-3 rounded-3 border">
                <div className="fw-semibold text-dark mb-1">Listing Requirements</div>
                <ul className="mb-0 ps-3">
                  <li>Stock quantity must be greater than 0.</li>
                  <li>Minimum order quantity is at least 5 {formData.unit}.</li>
                  <li>100% direct farm payment with 0% middleman fee.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Verification */}
      {activeTab === 'verification' && (
        <div className="glass-panel p-3 p-md-4">
          <div className="d-flex align-items-center gap-3 border-bottom pb-3 mb-3">
            <div className="p-2 p-sm-3 bg-white rounded-circle text-success shadow-sm">
              <ShieldCheck size={32} />
            </div>
            <div>
              <h5 className="fw-bold mb-1 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
                {t.bhoomiKycTitle}
              </h5>
              <div className="small fw-semibold text-success">{t.kycStatusBadge}</div>
            </div>
          </div>

          <div className="row g-2 g-md-3 mb-3">
              <div className="col-12 col-md-6">
              <div className="p-3 glass-card">
                <div className="small text-muted">{t.kycGrowerName}</div>
                <div className="fw-bold">{userName || 'Raghavendra Kulkarni'}</div>
              </div>
            </div>
            <div className="col-12 col-md-6">
              <div className="p-3 glass-card">
                <div className="small text-muted">{t.kycFruitsId}</div>
                <div className="fw-bold">{userId} (Verified)</div>
              </div>
            </div>
            <div className="col-12 col-md-6">
              <div className="p-3 glass-card">
                <div className="small text-muted">{t.kycParcelLabel}</div>
                <div className="fw-bold">{userLocality || 'Karnataka, India'}</div>
              </div>
            </div>
            <div className="col-12 col-md-6">
              <div className="p-3 glass-card">
                <div className="small text-muted">{t.kycApmcLabel}</div>
                <div className="fw-bold">Kolar APMC Market Yard</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Listing Modal */}
      {editingProduct && (
        <div
          className="modal show d-block"
          style={{
            backgroundColor: 'rgba(15, 25, 18, 0.65)',
            backdropFilter: 'blur(8px)',
            overscrollBehavior: 'contain',
          }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content glass-panel border-0 shadow-lg p-0 overflow-hidden mx-2">
              <div className="modal-header border-bottom bg-white bg-opacity-70 p-3">
                <h5 className="modal-title fw-bold fs-6" style={{ color: 'var(--color-primary-dark)' }}>
                  {t.editModalTitle}: {editingProduct.cropName}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => {
                    setEditingProduct(null);
                    setEditErrorMsg(null);
                  }}
                ></button>
              </div>
              <form onSubmit={handleEditSave}>
                <div className="modal-body p-3 p-md-4 bg-white bg-opacity-60">
                  {editErrorMsg && (
                    <div className="alert alert-danger py-2 small mb-3" role="alert">
                      {editErrorMsg}
                    </div>
                  )}
                  <div className="row g-3">
                    <div className="col-6">
                      <label className="form-label small fw-semibold">{t.priceReq}</label>
                      <input
                        type="number"
                        min="1"
                        required
                        className="form-control glass-input"
                        value={editingProduct.pricePerUnit}
                        onChange={(e) => setEditingProduct({ ...editingProduct, pricePerUnit: e.target.value })}
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-semibold">{t.stockReq}</label>
                      <input
                        type="number"
                        min="5"
                        required
                        className="form-control glass-input"
                        value={editingProduct.stockQuantity}
                        onChange={(e) => setEditingProduct({ ...editingProduct, stockQuantity: e.target.value })}
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-semibold">Min Order Qty * (min 5)</label>
                      <input
                        type="number"
                        min="5"
                        required
                        className="form-control glass-input"
                        value={editingProduct.minOrderQty ?? 5}
                        onChange={(e) => setEditingProduct({ ...editingProduct, minOrderQty: e.target.value })}
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-semibold">{t.harvestDateReq}</label>
                      <input
                        type="date"
                        required
                        className="form-control glass-input"
                        value={editingProduct.harvestDate}
                        onChange={(e) => setEditingProduct({ ...editingProduct, harvestDate: e.target.value })}
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">{t.descriptionLabel}</label>
                      <textarea
                        rows={2}
                        className="form-control glass-input"
                        value={editingProduct.description}
                        onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top bg-white bg-opacity-70 p-3 d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-glass-outline btn-sm"
                    onClick={() => setEditingProduct(null)}
                  >
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="btn btn-glass-primary btn-sm px-3">
                    {t.saveChangesBtn}
                  </button>
                </div>
              </form>
            </div>
          </div>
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
          onClose={() => setTrackingTarget(null)}
          onSubmitReview={submitOrderReview}
          t={t}
          language={language}
        />
      )}
    </div>
  );
};

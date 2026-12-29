import React, { useState, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Filter, ShieldCheck, MapPin, Check, Plus, AlertTriangle, Eye, SlidersHorizontal, X, Star } from 'lucide-react';
import { useApp, getEffectiveMinOrderQty } from '../context/AppContext';
import { localizeCategory, localizeCrop, localizeUnit } from '../data/translations';
import { useModalBehavior } from '../hooks/useModalBehavior';

const CATEGORY_COLORS = {
  Vegetables: ['#15803d', '#dcfce7'],
  Fruits: ['#b45309', '#fef3c7'],
  Grains: ['#854d0e', '#fef9c3'],
  'Leafy Greens': ['#166534', '#d1fae5'],
};

function getCategoryFallbackImage(category = 'Produce', cropName = '') {
  const [fg, bg] = CATEGORY_COLORS[category] || ['#1e5235', '#e8f2ea'];
  const title = (cropName || category).slice(0, 22);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
    <rect width="600" height="360" fill="${bg}"/>
    <circle cx="300" cy="145" r="56" fill="${fg}" fill-opacity="0.16"/>
    <text x="300" y="155" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="${fg}">${category}</text>
    <text x="300" y="235" text-anchor="middle" font-family="system-ui, sans-serif" font-size="18" font-weight="600" fill="${fg}">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export const BuyMarketplacePage = () => {
  const { products, addToCart, userId, t, language } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const searchFilter = searchParams.get('search') || '';
  const categoryFilter = searchParams.get('category') || 'All';
  const produceTypeFilter = searchParams.get('produceType') || 'All';
  const sortOption = searchParams.get('sort') || 'recommended';
  const maxPriceFilter = Number(searchParams.get('maxPrice') || '250');

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [addedToast, setAddedToast] = useState(null);

  useModalBehavior(Boolean(selectedProduct), () => setSelectedProduct(null));

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.farmerId === userId) return false;

      const matchSearch = p.cropName.toLowerCase().includes(searchFilter.toLowerCase()) ||
        p.category.toLowerCase().includes(searchFilter.toLowerCase()) ||
        p.farmerName.toLowerCase().includes(searchFilter.toLowerCase()) ||
        p.farmerLocality.toLowerCase().includes(searchFilter.toLowerCase());

      const matchCategory = categoryFilter === 'All' || p.category === categoryFilter;
      const matchType = produceTypeFilter === 'All' || p.produceType === produceTypeFilter;
      const matchPrice = p.pricePerUnit <= maxPriceFilter;

      return matchSearch && matchCategory && matchType && matchPrice;
    }).sort((a, b) => {
      if (sortOption === 'price_asc') return a.pricePerUnit - b.pricePerUnit;
      if (sortOption === 'price_desc') return b.pricePerUnit - a.pricePerUnit;
      if (sortOption === 'stock_desc') return b.stockQuantity - a.stockQuantity;
      return 0;
    });
  }, [products, userId, searchFilter, categoryFilter, produceTypeFilter, maxPriceFilter, sortOption]);

  const updateParam = (key, value) => {
    const newParams = new URLSearchParams(searchParams);
    if (!value || value === 'All') {
      newParams.delete(key);
    } else {
      newParams.set(key, value);
    }
    setSearchParams(newParams);
  };

  const handleAddToCart = (product) => {
    const minQty = getEffectiveMinOrderQty(product);
    addToCart(product, minQty);
    setAddedToast(`${t.addedToastPrefix} ${minQty} ${product.unit} ${product.cropName} ${t.addedToastSuffix}`.trim());
    setTimeout(() => setAddedToast(null), 3000);
  };

  const handleInstantBuy = (product) => {
    const minQty = getEffectiveMinOrderQty(product);
    addToCart(product, minQty);
    navigate('/checkout');
  };

  return (
    <div className="container py-3 py-md-4">
      {addedToast && (
        <div className="position-fixed bottom-0 end-0 p-3" style={{ zIndex: 1100 }}>
          <div className="glass-panel p-3 text-dark border-0 shadow-lg d-flex align-items-center gap-2">
            <Check size={18} className="text-success" />
            <span className="fw-semibold small">{addedToast}</span>
            <button
              type="button"
              className="btn-close ms-auto"
              onClick={() => setAddedToast(null)}
            ></button>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="glass-panel p-3 p-md-4 mb-3 mb-md-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <h1 className="h4 h3-md fw-bold mb-1" style={{ color: 'var(--color-primary-dark)' }}>
              {t.marketTitle}
            </h1>
            <p className="text-muted small mb-0 d-none d-sm-block">
              {t.marketSubtitle}
            </p>
          </div>
          <div className="small text-muted fw-semibold">
            <strong>{filteredProducts.length}</strong> {t.activeBatches}
          </div>
        </div>
      </div>

      {/* Mobile Filter Toggle Button */}
      <div className="d-lg-none mb-3 d-flex gap-2">
        <button
          className="btn btn-glass-primary flex-fill d-flex align-items-center justify-content-center gap-2"
          onClick={() => setMobileFilterOpen(!mobileFilterOpen)}
        >
          <SlidersHorizontal size={16} />
          {mobileFilterOpen ? t.hideFilters : t.showFilters}
        </button>
      </div>

      <div className="row g-3 g-md-4">
        {/* Filter Column (Desktop persistent, Mobile toggleable) */}
        <div className={`col-lg-3 ${mobileFilterOpen ? 'd-block' : 'd-none d-lg-block'}`}>
          <div className="glass-panel p-3 sticky-top" style={{ top: '80px' }}>
            <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-2">
              <h6 className="fw-bold mb-0 d-flex align-items-center gap-2" style={{ color: 'var(--color-primary-dark)' }}>
                <Filter size={16} className="text-success" /> {t.filterProduceTitle}
              </h6>
              {(categoryFilter !== 'All' || searchFilter || produceTypeFilter !== 'All' || maxPriceFilter < 250) && (
                <button
                  className="btn btn-link btn-sm text-decoration-none p-0 text-muted"
                  onClick={() => setSearchParams({})}
                >
                  {t.resetAll}
                </button>
              )}
            </div>

            <div className="mb-3">
              <label className="form-label small fw-semibold text-muted">{t.searchCropRegion}</label>
              <input
                type="text"
                className="form-control form-control-sm glass-input"
                placeholder={t.searchRegionPlaceholder}
                value={searchFilter}
                onChange={(e) => updateParam('search', e.target.value)}
              />
            </div>

            <div className="mb-3">
              <label className="form-label small fw-semibold text-muted">{t.cropCategoryLabel}</label>
              <select
                className="form-select form-select-sm glass-input"
                value={categoryFilter}
                onChange={(e) => updateParam('category', e.target.value)}
              >
                <option value="All">{t.filterAll}</option>
                <option value="Vegetables">{t.filterVegetables}</option>
                <option value="Fruits">{t.filterFruits}</option>
                <option value="Grains">{t.filterGrains}</option>
                <option value="Leafy Greens">{t.filterGreens}</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label small fw-semibold text-muted">{t.farmingPracticeLabel}</label>
              <div className="d-flex flex-wrap gap-1">
                <button
                  type="button"
                  className={`btn btn-sm flex-fill text-nowrap ${produceTypeFilter === 'All' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
                  style={{ minWidth: 'fit-content' }}
                  onClick={() => updateParam('produceType', 'All')}
                >
                  {t.filterTypeAll}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm flex-fill text-nowrap ${produceTypeFilter === 'organic' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
                  style={{ minWidth: 'fit-content' }}
                  onClick={() => updateParam('produceType', 'organic')}
                >
                  {t.organic}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm flex-fill text-nowrap ${produceTypeFilter === 'conventional' ? 'btn-glass-primary' : 'btn-glass-outline'}`}
                  style={{ minWidth: 'fit-content' }}
                  onClick={() => updateParam('produceType', 'conventional')}
                >
                  {t.conventional}
                </button>
              </div>
            </div>

            <div className="mb-3">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <label className="form-label small fw-semibold text-muted mb-0">{t.maxPriceLabel}</label>
                <span className="small fw-bold text-success">₹{maxPriceFilter}</span>
              </div>
              <input
                type="range"
                className="form-range"
                min="15"
                max="250"
                step="5"
                value={maxPriceFilter}
                onChange={(e) => updateParam('maxPrice', e.target.value)}
              />
              <div className="d-flex justify-content-between small text-muted">
                <span>₹15</span>
                <span>₹250</span>
              </div>
            </div>

            <div className="p-2 bg-white bg-opacity-60 rounded border small text-muted mt-3">
              <div className="d-flex align-items-center gap-1 text-success fw-semibold mb-1">
                <ShieldCheck size={14} /> {t.farmGateDirectTitle}
              </div>
              {t.farmGateDirectDesc}
            </div>
          </div>
        </div>

        {/* Right Listings Column */}
        <div className="col-lg-9">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 glass-panel p-2">
            <span className="small text-muted ps-1 ps-sm-2" style={{ fontSize: '0.8rem' }}>{t.sortByLabel}</span>
            <select
              className="form-select form-select-sm glass-input flex-grow-1 flex-sm-grow-0"
              style={{ width: 'auto', minWidth: '170px', fontSize: '0.82rem' }}
              value={sortOption}
              onChange={(e) => updateParam('sort', e.target.value)}
            >
              <option value="recommended">{t.sortRecommended}</option>
              <option value="price_asc">{t.sortByPriceAsc}</option>
              <option value="price_desc">{t.sortByPriceDesc}</option>
              <option value="stock_desc">{t.sortByStock}</option>
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="glass-panel p-4 p-md-5 text-center">
              <AlertTriangle size={36} className="text-warning mx-auto mb-2" />
              <h5 className="fw-bold">{t.noProduceFound}</h5>
              <p className="text-muted small mb-3">{t.noProduceDesc}</p>
              <button
                className="btn btn-glass-outline btn-sm mx-auto"
                onClick={() => setSearchParams({})}
              >
                {t.clearFiltersBtn}
              </button>
            </div>
          ) : (
            <div className="row g-3">
              {filteredProducts.map((product) => (
                <div key={product.id} className="col-sm-6 col-lg-4">
                  <div className="glass-card h-100 d-flex flex-column">
                    <div className="position-relative" style={{ height: '170px' }}>
                      <img
                        src={product.imageUrl}
                        alt={product.cropName}
                        className="w-100 h-100"
                        style={{ objectFit: 'cover' }}
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = getCategoryFallbackImage(product.category, product.cropName);
                        }}
                      />
                      <button
                        className="btn-quick-view position-absolute top-0 start-0 m-2 border-0"
                        title={t.modalProfileTitle}
                        onClick={() => setSelectedProduct(product)}
                      >
                        <Eye size={13} className="text-success" />
                        <span>{t.quickViewLabel}</span>
                      </button>
                    </div>

                    <div className="p-3 d-flex flex-column flex-grow-1">
                      <div className="d-flex justify-content-between align-items-start mb-1">
                        <h6 className="card-title fw-bold mb-0 text-truncate" style={{ fontSize: '0.95rem', color: 'var(--color-text-main)' }}>
                          {localizeCrop(product.cropName, language)}
                        </h6>
                        <span className="fw-bold text-success fs-6 text-nowrap ms-2">
                          ₹{product.pricePerUnit} <span className="small text-muted fw-normal" style={{ fontSize: '0.75rem' }}>/{localizeUnit(product.unit, language)}</span>
                        </span>
                      </div>

                      <div className="small text-muted mb-2">
                        <span
                          className="fw-semibold text-decoration-underline"
                          style={{ cursor: 'pointer', color: 'var(--color-primary-dark)' }}
                          onClick={() => setSelectedProduct(product)}
                        >
                          {product.farmerName}
                        </span>
                        {product.farmerVerified && (
                          <span title="Verified Producer" className="ms-1 d-inline">
                            <ShieldCheck size={13} className="text-success d-inline" />
                          </span>
                        )}
                        {product.reviewCount > 0 && (
                          <span className="ms-2 d-inline-flex align-items-center gap-1 fw-semibold text-warning-emphasis" style={{ fontSize: '0.75rem' }}>
                            <Star size={11} className="text-warning" fill="currentColor" />
                            <span>{product.avgRating} ({product.reviewCount})</span>
                          </span>
                        )}
                        <div className="text-truncate" style={{ fontSize: '0.75rem' }}>
                          <MapPin size={11} className="me-1 d-inline text-success" /> {product.farmerLocality}
                        </div>
                      </div>

                      <div className="small text-muted mb-3 flex-grow-1" style={{ fontSize: '0.8rem' }}>
                        {t.harvestedDate} <strong>{product.harvestDate}</strong> • {t.stock} <strong>{product.stockQuantity} {localizeUnit(product.unit, language)}</strong>
                        <div className="mt-1">
                          <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle" style={{ fontSize: '0.72rem' }}>
                            Min Order: {getEffectiveMinOrderQty(product)} {localizeUnit(product.unit, language)}
                          </span>
                        </div>
                      </div>

                      <div className="d-flex gap-2 pt-2 border-top mt-auto">
                        <button
                          onClick={() => handleAddToCart(product)}
                          className="btn btn-glass-outline btn-sm flex-fill d-flex align-items-center justify-content-center gap-1 px-1"
                          style={{ fontSize: '0.8rem' }}
                        >
                          <Plus size={13} /> {t.addToCart}
                        </button>
                        <button
                          onClick={() => handleInstantBuy(product)}
                          className="btn btn-glass-primary btn-sm flex-fill px-1 text-nowrap"
                          style={{ fontSize: '0.8rem' }}
                        >
                          {t.instantBuy}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
          style={{
            backgroundColor: 'rgba(15, 25, 18, 0.65)',
            backdropFilter: 'blur(6px)',
            overscrollBehavior: 'contain',
            zIndex: 1080,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedProduct(null);
            }
          }}
        >
          <div
            className="modal-surface w-100 overflow-hidden"
            style={{
              maxWidth: '780px',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              className="d-flex justify-content-between align-items-center gap-2 px-4 py-3 border-bottom"
              style={{ borderColor: 'var(--glass-border-darker)' }}
            >
              <h5 className="fw-bold mb-0 fs-6 fs-md-5" style={{ color: 'var(--color-primary-dark)' }}>
                {localizeCrop(selectedProduct.cropName, language)} — {t.modalProfileTitle}
              </h5>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedProduct(null)}
                aria-label={t.cancelBtn}
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 p-md-4 overflow-auto" style={{ overscrollBehavior: 'contain' }}>
              <div className="row g-3 g-md-4">
                <div className="col-md-5">
                  <img
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.cropName}
                    className="img-fluid rounded border mb-3 w-100"
                    style={{ maxHeight: '200px', objectFit: 'cover' }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = getCategoryFallbackImage(selectedProduct.category, selectedProduct.cropName);
                    }}
                  />
                  <div className="modal-surface-muted p-3 rounded">
                    <div className="small fw-bold text-muted mb-1" style={{ fontSize: '0.72rem' }}>{t.producerProfileBadge}</div>
                    <h6 className="fw-bold mb-1 d-flex align-items-center gap-1">
                      {selectedProduct.farmerName}
                      <ShieldCheck size={15} className="text-success" />
                    </h6>
                    <div className="small text-muted mb-2" style={{ fontSize: '0.78rem' }}>
                      <MapPin size={13} className="me-1 text-success" /> {selectedProduct.farmerLocality}
                    </div>
                    <div className="small fw-semibold text-success">{t.rtcParcelBadge}</div>
                  </div>
                </div>

                <div className="col-md-7">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small fw-bold text-uppercase text-muted">{localizeCategory(selectedProduct.category, language)}</span>
                    <h4 className="fw-bold text-success mb-0">
                      ₹{selectedProduct.pricePerUnit} <span className="small text-muted fs-6">/{selectedProduct.unit}</span>
                    </h4>
                  </div>

                  <p className="text-secondary mb-3 small">{selectedProduct.description}</p>

                  <div className="modal-surface-muted p-3 rounded-3 mb-3">
                    <h6 className="fw-semibold small text-muted mb-2">{t.harvestSpecsHeader}</h6>
                    <div className="row g-2 small">
                      <div className="col-6">
                        <span className="text-muted">{t.specHarvestDate}</span>
                        <div className="fw-bold">{selectedProduct.harvestDate}</div>
                      </div>
                      <div className="col-6">
                        <span className="text-muted">{t.specStock}</span>
                        <div className="fw-bold">
                          {selectedProduct.stockQuantity} {selectedProduct.unit}
                          <span className="text-success small fw-semibold ms-2">
                            (Min {getEffectiveMinOrderQty(selectedProduct)} {selectedProduct.unit})
                          </span>
                        </div>
                      </div>
                      <div className="col-6">
                        <span className="text-muted">{t.specPractice}</span>
                        <div className="fw-bold">{selectedProduct.produceType === 'organic' ? t.organic : t.conventional}</div>
                      </div>
                      <div className="col-6">
                        <span className="text-muted">{t.specFulfillment}</span>
                        <div className="fw-bold">{selectedProduct.deliveryAvailable ? t.pickupAndDelivery : t.pickupOnly}</div>
                      </div>
                    </div>
                  </div>

                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-glass-outline flex-fill py-2"
                      style={{ fontSize: '0.85rem' }}
                      onClick={() => {
                        handleAddToCart(selectedProduct);
                        setSelectedProduct(null);
                      }}
                    >
                      {t.addToCart}
                    </button>
                    <button
                      type="button"
                      className="btn btn-glass-primary flex-fill py-2"
                      style={{ fontSize: '0.85rem' }}
                      onClick={() => {
                        handleInstantBuy(selectedProduct);
                      }}
                    >
                      {t.checkoutBtn}
                    </button>
                  </div>

                  {selectedProduct.recentReviews?.length > 0 && (
                    <div className="modal-surface-muted p-3 rounded-3 mt-3">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <h6 className="fw-semibold small text-muted mb-0">{t.reviewsHeading}</h6>
                        <span className="small fw-bold text-success d-inline-flex align-items-center gap-1">
                          <Star size={13} className="text-warning" fill="currentColor" />
                          {selectedProduct.avgRating} ({selectedProduct.reviewCount})
                        </span>
                      </div>
                      <div className="d-flex flex-column gap-2">
                        {selectedProduct.recentReviews.map((rev) => (
                          <div key={rev.id} className="small border-top pt-2" style={{ borderColor: 'var(--glass-border-darker)' }}>
                            <div className="d-flex justify-content-between align-items-center">
                              <strong>{rev.buyerName}</strong>
                              <span className="text-warning fw-bold">★ {rev.rating}</span>
                            </div>
                            {rev.comment && <div className="text-muted">{rev.comment}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

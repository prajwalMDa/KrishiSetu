import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Search, ArrowRight, ShieldCheck, TrendingUp, CheckCircle, Truck, Store, MapPin, Radio, Zap } from 'lucide-react';
import { useApp, getEffectiveMinOrderQty } from '../context/AppContext';
import { localizeCrop } from '../data/translations';

export const HomePage = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const { products, addToCart, userId, t, language } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    document.body.classList.add('home-bg');
    return () => {
      document.body.classList.remove('home-bg');
    };
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/buy?search=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/buy');
    }
  };

  const trendingProduce = products.filter((p) => p.farmerId !== userId).slice(0, 4);

  return (
    <div>
      {/* Hero Section with Intense Frosted Glassmorphism */}
      <section className="py-3 py-md-5 position-relative overflow-hidden">
        <div className="container py-2 py-md-4">
          <div className="row align-items-center g-3 g-md-4">
            <div className="col-lg-7">
              <div className="glass-panel p-3 p-sm-4 p-md-5 shadow-lg">
                <h1 className="display-5 fw-bold mb-3" style={{ color: 'var(--color-primary-dark)', letterSpacing: '-0.03em', lineHeight: '1.2' }}>
                  {t.heroTitle}
                </h1>
                
                <p className="lead mb-4" style={{ fontSize: '1.05rem', lineHeight: '1.6', color: 'var(--color-text-main)', opacity: 0.9 }}>
                  {t.heroDesc}
                </p>

                {/* Search Bar with Glass Glow */}
                <form onSubmit={handleSearchSubmit} className="mb-4">
                  <div className="glass-card p-2 d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2" style={{ maxWidth: '600px' }}>
                    <div className="d-flex align-items-center gap-2 flex-grow-1">
                      <Search size={19} className="text-muted ms-2 flex-shrink-0" />
                      <input
                        type="text"
                        className="form-control border-0 bg-transparent shadow-none"
                        placeholder={t.searchPlaceholder}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn btn-glass-primary px-4 fw-semibold text-nowrap">
                      {t.searchBtn}
                    </button>
                  </div>
                </form>

                {/* Action Buttons */}
                <div className="d-flex flex-wrap gap-2 gap-sm-3">
                  <Link to="/market-prices" className="btn btn-glass-primary d-inline-flex align-items-center gap-2 hero-action-btn">
                    <TrendingUp size={18} />
                    {t.liveRadarBtn}
                  </Link>
                  <Link to="/buy" className="btn btn-glass-outline d-inline-flex align-items-center gap-2 hero-action-btn">
                    <Store size={18} />
                    {t.browseProduceBtn}
                  </Link>
                  <Link to="/sell" className="btn btn-glass-accent d-inline-flex align-items-center gap-2 hero-action-btn">
                    {t.joinFarmer} <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="glass-panel p-4 shadow-lg">
                <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-3" style={{ borderColor: 'rgba(255, 255, 255, 0.12)' }}>
                  <div>
                    <h6 className="fw-bold mb-0">
                      {t.kolarDirectTitle}
                    </h6>
                    <small className="text-muted">{t.kolarDirectSub}</small>
                  </div>
                </div>

                <div className="d-flex flex-column gap-3">
                  <div className="glass-card p-3 d-flex justify-content-between align-items-center">
                    <div>
                      <div className="fw-bold">Kolar Hybrid Tomato</div>
                      <small className="text-muted">{t.mandiBaseline}: ₹31.8/kg</small>
                    </div>
                    <div className="text-end">
                      <span className="fw-bold text-success fs-5">₹32.0 / kg</span>
                      <div><small className="text-muted">{t.farmGatePrice}</small></div>
                    </div>
                  </div>

                  <div className="glass-card p-3 d-flex justify-content-between align-items-center">
                    <div>
                      <div className="fw-bold">Bellary Red Onion</div>
                      <small className="text-muted">{t.mandiBaseline}: ₹45.5/kg</small>
                    </div>
                    <div className="text-end">
                      <span className="fw-bold text-success fs-5">₹46.0 / kg</span>
                      <div><small className="text-muted">{t.farmGatePrice}</small></div>
                    </div>
                  </div>

                  <div className="glass-card p-3 d-flex justify-content-between align-items-center">
                    <div>
                      <div className="fw-bold">Dharwad Sona Masoori Rice</div>
                      <small className="text-muted">{t.mandiBaseline}: ₹57.5/kg</small>
                    </div>
                    <div className="text-end">
                      <span className="fw-bold text-success fs-5">₹58.0 / kg</span>
                      <div><small className="text-muted">{t.farmGatePrice}</small></div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-top text-center" style={{ borderColor: 'rgba(255, 255, 255, 0.12)' }}>
                  <Link to="/market-prices" className="text-decoration-none small fw-semibold d-flex align-items-center justify-content-center gap-1 text-success">
                    <Zap size={14} className="text-warning" /> {t.openFullRadar}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured / Trending Produce Section */}
      <section className="py-5">
        <div className="container">
          <div className="glass-panel p-3 p-md-4 d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
            <div>
              <h2 className="fw-bold h3 mb-1" style={{ color: 'var(--color-primary-dark)' }}>
                {t.freshHarvests}
              </h2>
              <p className="text-muted mb-0">{t.freshHarvestsSub}</p>
            </div>
            <Link to="/buy" className="btn btn-glass-outline btn-sm mt-2 mt-sm-0">
              {t.browseAll} <ArrowRight size={15} />
            </Link>
          </div>

          <div className="row g-4">
            {trendingProduce.map((product) => (
              <div key={product.id} className="col-md-6 col-lg-3">
                <div className="glass-card h-100 d-flex flex-column">
                  <div className="position-relative" style={{ height: '180px', overflow: 'hidden' }}>
                    <img
                      src={product.imageUrl}
                      alt={product.cropName}
                      className="w-100 h-100"
                      style={{ objectFit: 'cover' }}
                    />
                  </div>

                  <div className="p-3 d-flex flex-column flex-grow-1">
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <h6 className="fw-bold mb-0" style={{ fontSize: '1rem', color: 'var(--color-primary-dark)' }}>
                        {localizeCrop(product.cropName, language)}
                      </h6>
                      <span className="fw-bold text-success fs-6">
                        ₹{product.pricePerUnit}/{product.unit}
                      </span>
                    </div>

                    <div className="small text-muted mb-2 d-flex align-items-center gap-1">
                      <MapPin size={13} className="text-success" />
                      <span className="text-truncate">{product.farmerLocality}</span>
                    </div>

                    <p className="text-muted small mb-3 flex-grow-1" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {product.description}
                    </p>

                    <div className="d-flex align-items-center justify-content-between pt-2 border-top mt-auto" style={{ borderColor: 'rgba(0, 0, 0, 0.08)' }}>
                      <div className="small text-muted">
                        {t.stock} <strong>{product.stockQuantity} {product.unit}</strong>
                        <div className="text-success fw-semibold" style={{ fontSize: '0.74rem' }}>
                          Min Order: {getEffectiveMinOrderQty(product)} {product.unit}
                        </div>
                      </div>
                      <button
                        onClick={() => addToCart(product, getEffectiveMinOrderQty(product))}
                        className="btn btn-glass-primary btn-sm px-3"
                      >
                        {t.addToCart}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it Works Section with Glass Panels */}
      <section className="py-5">
        <div className="container py-2">
          <div className="glass-panel p-4 text-center mb-4" style={{ maxWidth: '720px', margin: '0 auto' }}>
            <h2 className="fw-bold h3 mb-1" style={{ color: 'var(--color-primary-dark)' }}>{t.howItWorksTitle}</h2>
            <p className="text-muted mb-0">{t.howItWorksDesc}</p>
          </div>

          <div className="row g-4">
            <div className="col-md-4">
              <div className="glass-panel h-100 p-4 text-center">
                <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mx-auto mb-3 text-success shadow-lg" style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                  <CheckCircle size={32} />
                </div>
                <h5 className="fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>{t.step1Title}</h5>
                <p className="text-muted small mb-0">
                  {t.step1Desc}
                </p>
              </div>
            </div>

            <div className="col-md-4">
              <div className="glass-panel h-100 p-4 text-center">
                <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mx-auto mb-3 text-success shadow-lg" style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                  <TrendingUp size={32} />
                </div>
                <h5 className="fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>{t.step2Title}</h5>
                <p className="text-muted small mb-0">
                  {t.step2Desc}
                </p>
              </div>
            </div>

            <div className="col-md-4">
              <div className="glass-panel h-100 p-4 text-center">
                <div className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mx-auto mb-3 text-success shadow-lg" style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                  <Truck size={32} />
                </div>
                <h5 className="fw-bold mb-2" style={{ color: 'var(--color-primary-dark)' }}>{t.step3Title}</h5>
                <p className="text-muted small mb-0">
                  {t.step3Desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Guarantee Banner */}
      <section className="py-4 my-2">
        <div className="container">
          <div className="glass-panel p-4 d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-lg">
            <div className="d-flex align-items-center gap-3">
              <div className="p-3 rounded-circle text-success shadow-sm" style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                <ShieldCheck size={36} />
              </div>
              <div>
                <h5 className="fw-bold mb-1" style={{ color: 'var(--color-primary-dark)' }}>
                  {t.trustTitle}
                </h5>
                <p className="text-muted small mb-0">{t.trustDesc}</p>
              </div>
            </div>
            <Link to="/sell" className="btn btn-glass-primary">
              {t.joinFarmer}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

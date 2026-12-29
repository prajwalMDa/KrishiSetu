import React, { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ShoppingCart, User, Sprout, TrendingUp, Store, ShieldCheck, Menu, X, Globe, Moon, Sun, ChevronDown, Check, Settings, LogOut, Package } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SiteHeader = () => {
  const { cart, farmerOrders, userId, userName, userEmail, isLoggedIn, language, setLanguage, theme, toggleTheme, logout, t } = useApp();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef(null);

  const totalCartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const myOrdersCount = farmerOrders.filter(
    (o) =>
      o.buyerId === userId ||
      (o.buyerEmail && o.buyerEmail === userEmail) ||
      o.sellerId === userId
  ).length;

  const closeMenu = () => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
  };

  // Close profile dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="navbar-glass sticky-top py-2 py-lg-2">
      <div className="container d-flex align-items-center justify-content-between gap-2">
        {/* Brand */}
        <Link to="/" className="d-flex align-items-center gap-2 text-decoration-none min-w-0" onClick={closeMenu}>
          <div className="mobile-brand-icon d-inline-flex align-items-center justify-content-center bg-white rounded-3 p-2 shadow-sm border border-success border-opacity-25 flex-shrink-0">
            <Sprout size={24} className="text-success" />
          </div>
          <div className="min-w-0">
            <div className="mobile-brand-title fw-bold text-nowrap text-truncate" style={{ color: 'var(--color-primary-dark)', fontSize: '1.18rem', letterSpacing: '-0.02em', lineHeight: '1.15' }}>
              {t.brandTitle}
            </div>
            <span className="mobile-brand-sub text-nowrap text-truncate d-block" style={{ fontSize: '0.62rem', color: 'var(--color-text-muted)', fontWeight: 600, letterSpacing: '0.03em' }}>
              {t.brandSubtitle}
            </span>
          </div>
        </Link>

        {/* Desktop Navigation links */}
        <nav className="d-none d-lg-flex align-items-center gap-1">
          <NavLink to="/" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`} end>
            {t.navHome}
          </NavLink>
          <NavLink to="/market-prices" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`}>
            <TrendingUp size={16} className="d-inline-block me-1 text-success" />
            {t.navRadar}
          </NavLink>
          <NavLink to="/buy" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`}>
            <Store size={16} className="d-inline-block me-1 text-warning" />
            {t.navBuy}
          </NavLink>
          <NavLink to="/sell" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`}>
            {t.navSell}
          </NavLink>
          <NavLink to="/orders" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`}>
            <Package size={16} className="d-inline-block me-1 text-success" />
            {t.navOrders}
            {myOrdersCount > 0 && (
              <span className="ms-1 fw-bold text-success" style={{ fontSize: '0.8rem' }}>
                ({myOrdersCount})
              </span>
            )}
          </NavLink>
          <NavLink to="/about" className={({ isActive }) => `nav-link-glass ${isActive ? 'active' : ''}`}>
            {t.navAbout}
          </NavLink>
        </nav>

        {/* Right Action Icons: Cart, Profile (with Language, Theme, Role inside), Hamburger */}
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          {/* Cart Icon */}
          <Link to="/cart" className="mobile-nav-action btn btn-glass-outline position-relative px-2 px-sm-3 py-1 d-flex align-items-center justify-content-center gap-1" onClick={closeMenu} aria-label={t.cart}>
            <ShoppingCart size={20} />
            <span className="d-none d-sm-inline" style={{ fontSize: '0.88rem' }}>{t.cart}</span>
            {totalCartCount > 0 && (
              <span className="fw-bold text-success" style={{ fontSize: '0.85rem' }}>
                ({totalCartCount})
              </span>
            )}
          </Link>

          {/* User Profile & Settings Dropdown */}
          <div className="position-relative" ref={profileDropdownRef}>
            <button
              className="mobile-nav-action btn btn-glass-outline d-flex align-items-center justify-content-center gap-1 gap-sm-2 px-2 px-sm-3 shadow-sm"
              type="button"
              onClick={() => setProfileMenuOpen(!profileMenuOpen)}
              aria-expanded={profileMenuOpen}
              aria-label="Account menu"
            >
              <div className="d-inline-flex align-items-center justify-content-center bg-success bg-opacity-10 rounded-circle p-1">
                <User size={18} className="text-success" />
              </div>
              <span className="fw-semibold d-none d-sm-inline" style={{ fontSize: '0.86rem' }}>
                {isLoggedIn ? (userName ? userName.split(' ')[0] : 'Profile') : t.signIn}
              </span>
              <ChevronDown size={16} className="text-muted" />
            </button>

            {/* Profile Menu Popup Card */}
            {profileMenuOpen && (
              <div
                className="position-absolute end-0 mt-2 p-3 glass-panel shadow-lg border"
                style={{
                  width: 'min(280px, calc(100vw - 24px))',
                  zIndex: 1050,
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                }}
              >
                {/* User Header Summary */}
                <div className="d-flex align-items-center gap-2 pb-2 mb-3 border-bottom" style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
                  <div className="p-2 bg-success text-white rounded-circle d-flex align-items-center justify-content-center shadow-sm" style={{ width: 36, height: 36 }}>
                    <User size={18} />
                  </div>
                  <div className="overflow-hidden">
                    <div className="fw-bold text-truncate" style={{ fontSize: '0.88rem' }}>
                      {isLoggedIn ? (userName || 'KrishiSetu Member') : (t.guestUserLabel || 'Guest Visitor')}
                    </div>
                    <div className="text-muted small text-truncate" style={{ fontSize: '0.75rem' }}>
                      {isLoggedIn ? (userEmail || 'Bengaluru, Karnataka') : (t.notSignedInSub || 'Sign in to sync orders & harvests')}
                    </div>
                  </div>
                </div>

                {/* Section: Language Selection */}
                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted mb-1 d-flex align-items-center gap-1">
                    <Globe size={13} className="text-success" /> {t.languageLabel}
                  </label>
                  <div className="btn-group btn-group-sm w-100" role="group">
                    <button
                      type="button"
                      className={`btn btn-sm ${language === 'en' ? 'btn-success fw-bold text-white' : 'btn-light border text-muted'}`}
                      style={{ fontSize: '0.75rem' }}
                      onClick={() => setLanguage('en')}
                    >
                      English {language === 'en' && <Check size={12} className="ms-1" />}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${language === 'kn' ? 'btn-success fw-bold text-white' : 'btn-light border text-muted'}`}
                      style={{ fontSize: '0.75rem' }}
                      onClick={() => setLanguage('kn')}
                    >
                      ಕನ್ನಡ {language === 'kn' && <Check size={12} className="ms-1" />}
                    </button>
                  </div>
                </div>

                {/* Section: Dark / Light Theme Toggle */}
                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted mb-1 d-flex align-items-center gap-1">
                    {theme === 'dark' ? <Moon size={13} className="text-warning" /> : <Sun size={13} className="text-warning" />} {t.themeLabel}
                  </label>
                  <div className="d-flex align-items-center justify-content-between p-2 rounded-2 border" style={{ background: 'rgba(0,0,0,0.02)' }}>
                    <span className="small fw-semibold">{theme === 'dark' ? t.darkMode : t.lightMode}</span>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className={`btn btn-sm py-0 px-2 d-flex align-items-center gap-1 ${theme === 'dark' ? 'btn-warning text-dark' : 'btn-glass-primary'}`}
                      style={{ fontSize: '0.75rem' }}
                    >
                      {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
                      {theme === 'dark' ? t.switchLight : t.switchDark}
                    </button>
                  </div>
                </div>

                {/* Quick Portal Links */}
                <div className="border-top pt-2 d-flex flex-wrap gap-2">
                  <button
                    className="btn btn-glass-outline btn-sm flex-fill d-flex align-items-center justify-content-center gap-1 py-1"
                    style={{ fontSize: '0.78rem' }}
                    onClick={() => {
                      closeMenu();
                      navigate('/buy');
                    }}
                  >
                    {t.navBuy}
                  </button>
                  <button
                    className="btn btn-glass-outline btn-sm flex-fill d-flex align-items-center justify-content-center gap-1 py-1"
                    style={{ fontSize: '0.78rem' }}
                    onClick={() => {
                      closeMenu();
                      navigate('/orders');
                    }}
                  >
                    {t.navOrders}
                  </button>
                  <button
                    className="btn btn-glass-outline btn-sm flex-fill d-flex align-items-center justify-content-center gap-1 py-1"
                    style={{ fontSize: '0.78rem' }}
                    onClick={() => {
                      closeMenu();
                      navigate('/sell');
                    }}
                  >
                    {t.navSell}
                  </button>
                </div>

                {/* Clear Sign Out / Sign In Action */}
                <div className="border-top pt-2 mt-2">
                  {isLoggedIn ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold py-1"
                      style={{ fontSize: '0.8rem' }}
                      onClick={() => {
                        logout();
                        closeMenu();
                        navigate('/login');
                      }}
                    >
                      <LogOut size={14} />
                      <span>{t.logoutBtn || 'Logout'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-glass-primary w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold py-1"
                      style={{ fontSize: '0.8rem' }}
                      onClick={() => {
                        closeMenu();
                        navigate('/login');
                      }}
                    >
                      <User size={14} />
                      <span>{t.signIn}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mobile Hamburger Toggle Button */}
          <button
            className="mobile-nav-action btn btn-glass-outline d-lg-none p-2 d-flex align-items-center justify-content-center"
            type="button"
            aria-label="Toggle navigation"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Dropdown Menu */}
      {mobileMenuOpen && (
        <div className="d-lg-none border-top mt-2 pt-2 px-3 pb-3 mobile-nav-drawer shadow-lg">
          <nav className="d-flex flex-column gap-1 mb-3">
            <NavLink
              to="/"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
              end
            >
              {t.navHome}
            </NavLink>
            <NavLink
              to="/market-prices"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
            >
              <TrendingUp size={16} className="d-inline-block me-2 text-success" />
              {t.navRadar}
            </NavLink>
            <NavLink
              to="/buy"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
            >
              <Store size={16} className="d-inline-block me-2 text-warning" />
              {t.navBuy}
            </NavLink>
            <NavLink
              to="/sell"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
            >
              {t.navSell}
            </NavLink>
            <NavLink
              to="/orders"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
            >
              <Package size={16} className="d-inline-block me-2 text-success" />
              {t.navOrders} {myOrdersCount > 0 ? `(${myOrdersCount})` : ''}
            </NavLink>
            <NavLink
              to="/about"
              className={({ isActive }) => `nav-link-glass py-2 px-3 ${isActive ? 'active' : ''}`}
              onClick={closeMenu}
            >
              {t.navAbout}
            </NavLink>
          </nav>

          {/* Role and Quick Settings in mobile drawer */}
          <div className="border-top pt-2">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="small fw-semibold text-muted">{t.themeLabel}:</span>
              <button
                type="button"
                onClick={toggleTheme}
                className="btn btn-sm btn-glass-outline py-0 px-2 d-flex align-items-center gap-1"
                style={{ fontSize: '0.75rem' }}
              >
                {theme === 'dark' ? <Sun size={12} className="text-warning" /> : <Moon size={12} className="text-success" />}
                {theme === 'dark' ? t.lightMode : t.darkMode}
              </button>
            </div>

            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="small fw-semibold text-muted">{t.languageLabel}:</span>
              <div className="btn-group btn-group-sm" role="group">
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 ${language === 'en' ? 'btn-success fw-bold text-white' : 'btn-light border'}`}
                  style={{ fontSize: '0.72rem' }}
                  onClick={() => setLanguage('en')}
                >
                  English
                </button>
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 ${language === 'kn' ? 'btn-success fw-bold text-white' : 'btn-light border'}`}
                  style={{ fontSize: '0.72rem' }}
                  onClick={() => setLanguage('kn')}
                >
                  ಕನ್ನಡ
                </button>
              </div>
            </div>

            <div className="pt-2 border-top">
              {isLoggedIn ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold"
                  onClick={() => {
                    logout();
                    closeMenu();
                    navigate('/login');
                  }}
                >
                  <LogOut size={14} />
                  <span>{t.logoutBtn || 'Logout'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-glass-primary w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold"
                  onClick={() => {
                    closeMenu();
                    navigate('/login');
                  }}
                >
                  <User size={14} />
                  <span>{t.signIn}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export const SiteFooter = () => {
  const { t } = useApp();
  return (
    <footer className="footer-glass py-5 mt-5">
      <div className="container">
        <div className="row g-4 mb-4">
          <div className="col-lg-4 col-md-6">
            <div className="d-flex align-items-center gap-2 mb-3">
              <Sprout size={24} className="text-warning" />
              <h5 className="mb-0 text-white fw-bold">{t.brandTitle} Karnataka</h5>
            </div>
            <p className="small text-light-50 mb-3" style={{ maxWidth: '340px', lineHeight: '1.6' }}>
              {t.footerDesc}
            </p>
            <div className="d-flex align-items-center gap-2 text-warning small fw-semibold">
              <ShieldCheck size={16} /> {t.ksambCertified}
            </div>
          </div>

          <div className="col-lg-2 col-6">
            <h6 className="text-white fw-semibold mb-3">{t.quickLinks}</h6>
            <ul className="list-unstyled d-flex flex-column gap-2 small">
              <li><Link to="/buy">{t.navBuy}</Link></li>
              <li><Link to="/orders">{t.navOrders}</Link></li>
              <li><Link to="/market-prices">{t.navRadar}</Link></li>
              <li><Link to="/sell">{t.navSell}</Link></li>
              <li><Link to="/about">{t.navAbout}</Link></li>
            </ul>
          </div>

          <div className="col-lg-3 col-6">
            <h6 className="text-white fw-semibold mb-3">{t.karnatakaHubs}</h6>
            <ul className="list-unstyled d-flex flex-column gap-2 small">
              <li><Link to="/market-prices">Kolar APMC Live</Link></li>
              <li><Link to="/market-prices">Yeshwantpur Yard</Link></li>
              <li><Link to="/market-prices">Mysuru APMC</Link></li>
              <li><Link to="/sell">Producer KYC</Link></li>
            </ul>
          </div>

          <div className="col-lg-3 col-md-6">
            <h6 className="text-white fw-semibold mb-3">{t.contactSupport}</h6>
            <ul className="list-unstyled d-flex flex-column gap-2 small">
              <li><Link to="/about">{t.navAbout}</Link></li>
              <li><a href="mailto:krishisetu.helpdesk@gmail.com">krishisetu.helpdesk@gmail.com</a></li>
              <li><Link to="/privacy">{t.privacyPolicyLabel}</Link></li>
              <li><Link to="/terms">{t.termsConditionsLabel}</Link></li>
              <li>
                <button
                  type="button"
                  className="btn btn-link p-0 text-decoration-none small"
                  style={{ color: 'inherit', fontSize: 'inherit' }}
                  onClick={() => window.dispatchEvent(new CustomEvent('krishisetu:open-cookie-banner'))}
                >
                  {t.cookieSettingsLink}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <hr style={{ borderColor: 'rgba(255, 255, 255, 0.1)' }} />

        <div className="d-flex flex-wrap justify-content-between align-items-center pt-2 small text-light-50 gap-2">
          <div>
            © 2026 {t.brandTitle} Karnataka. {t.allRightsReserved}
          </div>
          <div>
            {t.regionalNodeLabel}
          </div>
        </div>
      </div>
    </footer>
  );
};

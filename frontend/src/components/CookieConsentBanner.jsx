import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

const CONSENT_STORAGE_KEY = 'krishisetu_cookie_consent';

/**
 * Bilingual Cookie & Local Storage consent banner anchored on bottom-left
 * so it never overlaps the bottom-right KrishiChatbot floating trigger.
 */
export const CookieConsentBanner = () => {
  const { t } = useApp();
  const [visible, setVisible] = useState(() => !localStorage.getItem(CONSENT_STORAGE_KEY));
  const [showPrefs, setShowPrefs] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
      return saved ? JSON.parse(saved).analytics !== false : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleOpen = () => {
      setShowPrefs(true);
      setVisible(true);
    };
    window.addEventListener('krishisetu:open-cookie-banner', handleOpen);
    return () => window.removeEventListener('krishisetu:open-cookie-banner', handleOpen);
  }, []);

  if (!visible) return null;

  const saveConsent = (mode, analytics) => {
    localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({
        mode,
        essential: true,
        analytics: Boolean(analytics),
        updatedAt: new Date().toISOString(),
      })
    );
    setAnalyticsEnabled(Boolean(analytics));
    setVisible(false);
    setShowPrefs(false);
  };

  return (
    <aside
      role="region"
      aria-label={t.cookieBannerTitle}
      className="position-fixed modal-surface p-3 shadow-lg"
      style={{
        bottom: '16px',
        left: '16px',
        width: 'min(420px, calc(100vw - 88px))',
        zIndex: 1045,
      }}
    >
      <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
        <div className="d-flex align-items-center gap-2">
          <div
            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
            style={{
              width: '32px',
              height: '32px',
              backgroundColor: 'rgba(25, 135, 84, 0.14)',
              color: '#198754',
            }}
          >
            <Cookie size={17} />
          </div>
          <h6 className="fw-bold mb-0 small" style={{ color: 'var(--color-primary-dark)' }}>
            {t.cookieBannerTitle}
          </h6>
        </div>

        <button
          type="button"
          className="modal-close-btn"
          style={{ width: '28px', height: '28px', minWidth: '28px', minHeight: '28px' }}
          onClick={() => saveConsent('essential', false)}
          aria-label={t.cookieEssentialBtn}
        >
          <X size={15} />
        </button>
      </div>

      <p className="text-muted small mb-2" style={{ fontSize: '0.78rem', lineHeight: 1.45 }}>
        {t.cookieBannerDesc}{' '}
        <Link to="/privacy" className="text-success fw-semibold text-decoration-none">
          {t.privacyPolicyLabel}
        </Link>{' '}
        {t.andLabel}{' '}
        <Link to="/terms" className="text-success fw-semibold text-decoration-none">
          {t.termsConditionsLabel}
        </Link>
        .
      </p>

      {showPrefs && (
        <div className="modal-surface-muted p-2 rounded-3 mb-2 small">
          <div className="d-flex justify-content-between align-items-center py-1">
            <div>
              <div className="fw-semibold d-flex align-items-center gap-1" style={{ fontSize: '0.76rem' }}>
                <ShieldCheck size={13} className="text-success" />
                <span>{t.cookieEssentialLabel}</span>
              </div>
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                {t.cookieEssentialDesc}
              </div>
            </div>
            <span className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">
              {t.cookieAlwaysOn}
            </span>
          </div>

          <div className="form-check form-switch d-flex justify-content-between align-items-center ps-0 pt-2 mt-1 border-top" style={{ borderColor: 'var(--glass-border-darker)' }}>
            <label htmlFor="cookie-analytics-switch" className="small mb-0" style={{ cursor: 'pointer' }}>
              <div className="fw-semibold" style={{ fontSize: '0.76rem' }}>
                {t.cookieAnalyticsLabel}
              </div>
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                {t.cookieAnalyticsDesc}
              </div>
            </label>
            <input
              id="cookie-analytics-switch"
              type="checkbox"
              role="switch"
              className="form-check-input ms-2 flex-shrink-0"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
            />
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center pt-1">
        <button
          type="button"
          className="btn btn-link btn-sm p-0 text-decoration-none text-muted d-inline-flex align-items-center gap-1"
          style={{ fontSize: '0.76rem' }}
          onClick={() => setShowPrefs((prev) => !prev)}
        >
          <SlidersHorizontal size={12} />
          <span>{showPrefs ? t.cookieHidePrefs : t.cookieManageBtn}</span>
        </button>

        <div className="d-flex gap-2 ms-auto">
          <button
            type="button"
            className="btn btn-sm btn-glass-outline py-1 px-2"
            style={{ fontSize: '0.76rem' }}
            onClick={() => saveConsent('essential', false)}
          >
            {t.cookieEssentialBtn}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-glass-primary py-1 px-3"
            style={{ fontSize: '0.76rem' }}
            onClick={() => saveConsent(showPrefs ? (analyticsEnabled ? 'accepted' : 'essential') : 'accepted', showPrefs ? analyticsEnabled : true)}
          >
            {showPrefs ? t.cookieSaveBtn : t.cookieAcceptBtn}
          </button>
        </div>
      </div>
    </aside>
  );
};

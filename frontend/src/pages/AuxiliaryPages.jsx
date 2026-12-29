import React from 'react';
import { useApp } from '../context/AppContext';
export { AuthPage } from './AuthPage';

export const AboutPage = () => {
  const { t } = useApp();

  return (
    <div className="container py-5">
      <div className="glass-panel p-4 p-md-5 mx-auto shadow-lg" style={{ maxWidth: '820px' }}>
        <h1 className="h2 fw-bold mb-3" style={{ color: 'var(--color-primary-dark)' }}>
          {t.aboutTitle}
        </h1>
        <p className="lead text-secondary mb-4" style={{ fontSize: '1.05rem', lineHeight: '1.7' }}>
          {t.aboutLead}
        </p>

        <hr className="my-4" />

        <div className="row g-4 mb-4">
          <div className="col-md-4">
            <h6 className="fw-bold text-success">{t.aboutF1Title}</h6>
            <p className="small text-muted">
              {t.aboutF1Desc}
            </p>
          </div>
          <div className="col-md-4">
            <h6 className="fw-bold text-success">{t.aboutF2Title}</h6>
            <p className="small text-muted">
              {t.aboutF2Desc}
            </p>
          </div>
          <div className="col-md-4">
            <h6 className="fw-bold text-success">{t.aboutF3Title}</h6>
            <p className="small text-muted">
              {t.aboutF3Desc}
            </p>
          </div>
        </div>

        <div className="p-4 bg-white bg-opacity-70 rounded border">
          <h6 className="fw-bold mb-2">{t.kisanHelpdeskTitle}</h6>
          <p className="small text-muted mb-3">
            {t.kisanHelpdeskSub}
          </p>
          <div className="d-flex flex-wrap gap-4 small">
            <div><strong>{t.tollFreeLabel}</strong> 1800-425-3553 (Karnataka Agronet)</div>
            <div>
              <strong>Email:</strong>{' '}
              <a
                href="mailto:krishisetu.helpdesk@gmail.com"
                className="text-success text-decoration-none fw-semibold"
              >
                krishisetu.helpdesk@gmail.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

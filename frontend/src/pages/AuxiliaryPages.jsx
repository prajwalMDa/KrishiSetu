import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Mail, User } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AuthPage = () => {
  const [searchParams] = useSearchParams();
  const [isSignup, setIsSignup] = useState(searchParams.get('mode') === 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState('');

  const { login, register, t } = useApp();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    const targetEmail = email || 'ananya@bengaluru.in';
    const result = isSignup
      ? await register({ name: name || 'KrishiSetu Member', email: targetEmail, password, role: 'consumer' })
      : await login(targetEmail, 'consumer', password);

    if (result && result.ok === false) {
      setAuthError(result.error || 'Authentication failed');
      return;
    }

    navigate('/');
  };

  return (
    <div className="container py-5">
      <div className="glass-panel p-4 p-md-5 mx-auto shadow-lg" style={{ maxWidth: '480px' }}>
        <div className="text-center mb-4">
          <h2 className="fw-bold mb-1" style={{ color: 'var(--color-primary-dark)' }}>
            {isSignup ? t.authRegisterTitle : t.authLoginTitle}
          </h2>
          <p className="text-muted small">
            {isSignup ? t.authRegisterSub : t.authLoginSub}
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          {authError && (
            <div className="alert alert-danger py-2 small mb-3" role="alert">
              {authError}
            </div>
          )}
          {isSignup && (
            <div className="mb-3">
              <label className="form-label small fw-semibold">{t.fullLegalName}</label>
              <div className="input-group">
                <span className="input-group-text bg-white border-0 shadow-sm"><User size={16} /></span>
                <input
                  type="text"
                  required
                  className="form-control glass-input"
                  placeholder="e.g. Raghavendra Kulkarni"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="mb-3">
            <label className="form-label small fw-semibold">{t.emailOrMobile}</label>
            <div className="input-group">
              <span className="input-group-text bg-white border-0 shadow-sm"><Mail size={16} /></span>
              <input
                type="text"
                required
                className="form-control glass-input"
                placeholder="name@karnataka.in or +91..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="mb-4">
            <label className="form-label small fw-semibold">{t.passwordLabel}</label>
            <div className="input-group">
              <span className="input-group-text bg-white border-0 shadow-sm"><Lock size={16} /></span>
              <input
                type="password"
                required
                className="form-control glass-input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          {isSignup && (
            <div className="form-check small mb-3">
              <input
                type="checkbox"
                id="legal-consent-check"
                required
                className="form-check-input"
              />
              <label htmlFor="legal-consent-check" className="form-check-label text-muted">
                {t.agreePrefix}{' '}
                <Link to="/terms" className="text-success fw-semibold text-decoration-none">
                  {t.termsConditionsLabel}
                </Link>{' '}
                {t.andLabel}{' '}
                <Link to="/privacy" className="text-success fw-semibold text-decoration-none">
                  {t.privacyPolicyLabel}
                </Link>
              </label>
            </div>
          )}

          <button type="submit" className="btn btn-glass-primary w-100 fw-semibold py-2">
            {isSignup ? t.authRegisterTitle : t.signIn}
          </button>
        </form>

        <div className="text-center mt-4 pt-3 border-top small">
          {isSignup ? (
            <span>
              {t.alreadyRegistered}{' '}
              <button className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-success" onClick={() => setIsSignup(false)}>
                {t.signIn}
              </button>
            </span>
          ) : (
            <span>
              {t.newToKrishi}{' '}
              <button className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-success" onClick={() => setIsSignup(true)}>
                {t.createAccountBtn}
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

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

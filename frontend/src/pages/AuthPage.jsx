import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Lock,
  Mail,
  User,
  Smartphone,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Sprout,
  RefreshCw
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OtpDigitInput } from '../components/OtpDigitInput';

const KARNATAKA_LOCALITIES = [
  'Bengaluru, Karnataka',
  'Mysuru, Karnataka',
  'Kolar APMC Belt, Karnataka',
  'Hubballi-Dharwad, Karnataka',
  'Belagavi, Karnataka',
  'Mangaluru, Karnataka',
  'Shivamogga, Karnataka',
  'Tumakuru, Karnataka',
  'Vijayapura, Karnataka'
];

function computePasswordStrength(pw) {
  if (!pw) return { score: 0, label: '', color: 'bg-secondary' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 25, label: 'Weak', color: 'bg-danger' };
  if (score === 2) return { score: 55, label: 'Fair', color: 'bg-warning' };
  if (score === 3) return { score: 80, label: 'Good', color: 'bg-info' };
  return { score: 100, label: 'Strong', color: 'bg-success' };
}

export const AuthPage = () => {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';

  // mode: 'login' | 'signup' | 'reset'
  const [mode, setMode] = useState(initialMode);
  // loginMethod: 'otp' | 'password'
  const [loginMethod, setLoginMethod] = useState('otp');

  // Shared credentials
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Signup-only fields
  const [fullName, setFullName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [locality, setLocality] = useState(KARNATAKA_LOCALITIES[0]);

  // Reset password field
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpMeta, setOtpMeta] = useState(null); // { maskedTarget, channel, mode, devOtp }
  const [cooldown, setCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const { login, register, sendOtp, verifyOtpLogin, resetPasswordWithOtp, t } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    setMode(searchParams.get('mode') === 'signup' ? 'signup' : 'login');
  }, [searchParams]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const resetOtpFlow = () => {
    setOtpSent(false);
    setOtpCode('');
    setOtpMeta(null);
    setAuthError('');
    setAuthNotice('');
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    resetOtpFlow();
    setPassword('');
    setNewPassword('');
  };

  const handleRequestOtp = async (purpose) => {
    setAuthError('');
    setAuthNotice('');
    if (!identifier.trim()) {
      setAuthError(t.otpEnterIdentifierErr || 'Please enter your email address or 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendOtp({ identifier: identifier.trim(), purpose });
      setOtpMeta(res);
      setOtpSent(true);
      setOtpCode('');
      setCooldown(25);
      setAuthNotice(
        `${t.otpSentBannerPrefix || '6-digit verification code sent to'} ${res.maskedTarget}`
      );
    } catch (err) {
      setAuthError(err?.message || 'Unable to send OTP. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpLoginSubmit = async (e) => {
    e.preventDefault();
    if (!otpSent) {
      await handleRequestOtp('login');
      return;
    }
    if (otpCode.length !== 6) {
      setAuthError(t.otpEnterSixErr || 'Please enter all 6 digits of your OTP.');
      return;
    }

    setAuthError('');
    setSubmitting(true);
    try {
      const res = await verifyOtpLogin({ identifier: identifier.trim(), code: otpCode, role: 'consumer' });
      if (!res.ok) {
        setAuthError(res.error || 'OTP verification failed');
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSubmitting(true);
    try {
      const res = await login(identifier.trim(), 'consumer', password);
      if (!res.ok) {
        setAuthError(res.error || 'Invalid credentials');
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    if (!otpSent) {
      if (!fullName.trim() || !identifier.trim() || password.length < 6) {
        setAuthError(t.signupMinPasswordErr || 'Enter name, email/mobile, and a password of at least 6 characters.');
        return;
      }
      await handleRequestOtp('signup');
      return;
    }

    if (otpCode.length !== 6) {
      setAuthError(t.otpEnterSixErr || 'Please enter all 6 digits of your OTP.');
      return;
    }

    setAuthError('');
    setSubmitting(true);
    try {
      const res = await register({
        name: fullName.trim(),
        email: identifier.trim(),
        phone: phoneInput.trim() || null,
        locality,
        password,
        role: 'consumer',
        otpCode,
        requireOtp: true
      });
      if (!res.ok) {
        setAuthError(res.error || 'Registration failed');
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!otpSent) {
      await handleRequestOtp('reset');
      return;
    }
    if (otpCode.length !== 6) {
      setAuthError(t.otpEnterSixErr || 'Please enter all 6 digits of your OTP.');
      return;
    }
    if (newPassword.length < 6) {
      setAuthError(t.resetMinPasswordErr || 'New password must be at least 6 characters.');
      return;
    }

    setAuthError('');
    setSubmitting(true);
    try {
      const res = await resetPasswordWithOtp({
        identifier: identifier.trim(),
        code: otpCode,
        newPassword
      });
      if (!res.ok) {
        setAuthError(res.error || 'Password reset failed');
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const pwStrength = computePasswordStrength(password);

  return (
    <div className="container py-4 py-md-5">
      <div className="row justify-content-center align-items-stretch g-4 mx-auto" style={{ maxWidth: '960px' }}>
        {/* Left Brand & Security Highlights */}
        <div className="col-lg-5 d-none d-lg-flex">
          <div className="glass-panel p-4 p-xl-5 d-flex flex-column justify-content-between w-100">
            <div>
              <div className="d-inline-flex align-items-center gap-2 px-3 py-1 rounded-pill small fw-bold mb-3 bg-success bg-opacity-10 text-success border border-success border-opacity-25">
                <ShieldCheck size={15} />
                <span>{t.authBadge}</span>
              </div>
              <h2 className="fw-bold mb-3" style={{ color: 'var(--color-primary-dark)' }}>
                {t.authHeroHeading || 'Direct Karnataka Farm & Buyer Access'}
              </h2>
              <p className="text-muted small mb-4" style={{ lineHeight: 1.65 }}>
                {t.authHeroDesc || 'Sign in using 6-digit OTP verification or your password to trade crops, manage your Farmer Portal inventory, track Razorpay payments, and monitor live APMC mandi prices.'}
              </p>

              <div className="d-flex flex-column gap-3 small">
                <div className="d-flex align-items-start gap-2">
                  <CheckCircle2 size={17} className="text-success flex-shrink-0 mt-1" />
                  <div>
                    <div className="fw-bold">{t.authFeat1Title || '6-Digit OTP Verification'}</div>
                    <div className="text-muted">{t.authFeat1Desc || 'Instant passwordless login & verified account signup.'}</div>
                  </div>
                </div>
                <div className="d-flex align-items-start gap-2">
                  <Sprout size={17} className="text-success flex-shrink-0 mt-1" />
                  <div>
                    <div className="fw-bold">{t.authFeat2Title || 'Unified Farmer & Buyer Trade'}</div>
                    <div className="text-muted">{t.authFeat2Desc || 'Buy fresh Karnataka crops or publish harvests from one account.'}</div>
                  </div>
                </div>
                <div className="d-flex align-items-start gap-2">
                  <Lock size={17} className="text-success flex-shrink-0 mt-1" />
                  <div>
                    <div className="fw-bold">{t.authFeat3Title || 'Encrypted Session & Razorpay Sync'}</div>
                    <div className="text-muted">{t.authFeat3Desc || 'JWT-protected sessions synced to Neon Postgres.'}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-surface-muted p-3 rounded-3 small mt-4 border border-success border-opacity-25">
              <div className="fw-bold text-success mb-1">{t.demoAccountTitle || 'Quick Test Account'}</div>
              <div className="text-muted mb-2">
                <code>ananya@bengaluru.in</code> • Pass: <code>krishi123</code>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-glass-outline py-1 px-2"
                onClick={() => {
                  setMode('login');
                  setIdentifier('ananya@bengaluru.in');
                  setPassword('krishi123');
                  resetOtpFlow();
                }}
              >
                {t.demoAutofillBtn || 'Fill Test Credentials'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth Form */}
        <div className="col-12 col-lg-7">
          <div className="glass-panel p-4 p-md-5 shadow-lg h-100">
            {/* Mode Header */}
            <div className="text-center mb-3">
              <h2 className="fw-bold mb-1" style={{ color: 'var(--color-primary-dark)' }}>
                {mode === 'signup'
                  ? t.authRegisterTitle
                  : mode === 'reset'
                    ? t.authResetTitle || 'Reset Password via OTP'
                    : t.authLoginTitle}
              </h2>
              <p className="text-muted small mb-0">
                {mode === 'signup'
                  ? t.authRegisterSub
                  : mode === 'reset'
                    ? t.authResetSub || 'Verify your email or mobile with a 6-digit OTP to set a new password.'
                    : t.authLoginSub}
              </p>
            </div>

            {/* Login Method Tabs (OTP vs Password) */}
            {mode === 'login' && (
              <div className="d-flex gap-2 p-1 rounded-3 modal-surface-muted mb-4">
                <button
                  type="button"
                  className={`btn btn-sm flex-fill fw-semibold d-flex align-items-center justify-content-center gap-2 ${
                    loginMethod === 'otp' ? 'btn-glass-primary' : 'btn-link text-decoration-none text-muted'
                  }`}
                  onClick={() => {
                    setLoginMethod('otp');
                    resetOtpFlow();
                  }}
                >
                  <Smartphone size={15} />
                  <span>{t.loginWithOtpTab || 'OTP Verification'}</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm flex-fill fw-semibold d-flex align-items-center justify-content-center gap-2 ${
                    loginMethod === 'password' ? 'btn-glass-primary' : 'btn-link text-decoration-none text-muted'
                  }`}
                  onClick={() => {
                    setLoginMethod('password');
                    resetOtpFlow();
                  }}
                >
                  <KeyRound size={15} />
                  <span>{t.loginWithPasswordTab || 'Password'}</span>
                </button>
              </div>
            )}

            {/* Alerts & Live Test Mode OTP Preview */}
            {authError && (
              <div className="alert alert-danger py-2 small mb-3" role="alert">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="alert alert-success py-2 small mb-3" role="status">
                {authNotice}
              </div>
            )}
            {otpSent && otpMeta?.devOtp && (
              <div className="modal-surface-muted p-3 rounded-3 mb-3 border border-success border-opacity-50 d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="small">
                  <div className="fw-bold text-success">{t.testOtpReadyLabel || 'Test Mode OTP Delivered'}</div>
                  <div className="text-muted">
                    {t.testOtpUseCode || 'Your 6-digit code:'}{' '}
                    <strong className="fs-6 text-dark ms-1">{otpMeta.devOtp}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-glass-primary"
                  onClick={() => setOtpCode(otpMeta.devOtp)}
                >
                  {t.autoFillOtpBtn || 'Auto-fill OTP'}
                </button>
              </div>
            )}

            {/* FORM 1: OTP LOGIN */}
            {mode === 'login' && loginMethod === 'otp' && (
              <form onSubmit={handleOtpLoginSubmit}>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">{t.emailOrMobile}</label>
                  <div className="input-group">
                    <span className="input-group-text bg-white border-0 shadow-sm"><Mail size={16} /></span>
                    <input
                      type="text"
                      required
                      disabled={otpSent}
                      className="form-control glass-input"
                      placeholder="ananya@bengaluru.in or +91 98860 12345"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </div>
                </div>

                {otpSent && (
                  <div className="mb-4">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <label className="form-label small fw-semibold mb-0">{t.enterOtpLabel || 'Enter 6-Digit OTP'}</label>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-success text-decoration-none"
                        onClick={resetOtpFlow}
                      >
                        {t.changeNumberBtn || 'Change email/mobile'}
                      </button>
                    </div>
                    <OtpDigitInput value={otpCode} onChange={setOtpCode} disabled={submitting} />
                    <div className="d-flex justify-content-between align-items-center mt-2 small text-muted">
                      <span>{t.otpExpiryHint || 'Valid for 5 minutes'}</span>
                      <button
                        type="button"
                        disabled={cooldown > 0 || submitting}
                        className="btn btn-link btn-sm p-0 text-success fw-semibold text-decoration-none d-inline-flex align-items-center gap-1"
                        onClick={() => handleRequestOtp('login')}
                      >
                        <RefreshCw size={12} />
                        <span>
                          {cooldown > 0
                            ? `${t.resendInPrefix || 'Resend in'} ${cooldown}s`
                            : t.resendOtpBtn || 'Resend OTP'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <button type="submit" disabled={submitting} className="btn btn-glass-primary w-100 fw-semibold py-2">
                  {submitting
                    ? t.verifyingOtpBtn || 'Please wait...'
                    : otpSent
                      ? t.verifyAndSignInBtn || 'Verify OTP & Sign In'
                      : t.sendOtpBtn || 'Send 6-Digit OTP'}
                </button>
              </form>
            )}

            {/* FORM 2: PASSWORD LOGIN */}
            {mode === 'login' && loginMethod === 'password' && (
              <form onSubmit={handlePasswordLoginSubmit}>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">{t.emailOrMobile}</label>
                  <div className="input-group">
                    <span className="input-group-text bg-white border-0 shadow-sm"><Mail size={16} /></span>
                    <input
                      type="text"
                      required
                      className="form-control glass-input"
                      placeholder="ananya@bengaluru.in or +91 98860 12345"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </div>
                </div>

                <div className="mb-2">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label small fw-semibold mb-0">{t.passwordLabel}</label>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-success text-decoration-none fw-semibold"
                      onClick={() => switchMode('reset')}
                    >
                      {t.forgotPasswordLink || 'Forgot Password?'}
                    </button>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-white border-0 shadow-sm"><Lock size={16} /></span>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      className="form-control glass-input"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-glass-outline border-0"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={submitting} className="btn btn-glass-primary w-100 fw-semibold py-2 mt-3">
                  {submitting ? t.verifyingOtpBtn || 'Signing in...' : t.signIn}
                </button>
              </form>
            )}

            {/* FORM 3: SIGNUP WITH 2-STEP OTP */}
            {mode === 'signup' && (
              <form onSubmit={handleSignupSubmit}>
                {!otpSent ? (
                  <>
                    <div className="mb-3">
                      <label className="form-label small fw-semibold">{t.fullLegalName} *</label>
                      <div className="input-group">
                        <span className="input-group-text bg-white border-0 shadow-sm"><User size={16} /></span>
                        <input
                          type="text"
                          required
                          className="form-control glass-input"
                          placeholder="e.g. Mahesh Patil"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="row g-2 mb-3">
                      <div className="col-md-7">
                        <label className="form-label small fw-semibold">{t.emailOrMobile} *</label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-0 shadow-sm"><Mail size={16} /></span>
                          <input
                            type="text"
                            required
                            className="form-control glass-input"
                            placeholder="name@karnataka.in or 9886012345"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="col-md-5">
                        <label className="form-label small fw-semibold">{t.optionalPhoneLabel || 'Mobile (+91)'}</label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-0 shadow-sm"><Smartphone size={15} /></span>
                          <input
                            type="tel"
                            className="form-control glass-input"
                            placeholder="9886012345"
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mb-3">
                      <label className="form-label small fw-semibold">{t.karnatakaDistrictLabel || 'Karnataka Locality / APMC Belt'}</label>
                      <div className="input-group">
                        <span className="input-group-text bg-white border-0 shadow-sm"><MapPin size={16} /></span>
                        <select
                          className="form-select glass-input"
                          value={locality}
                          onChange={(e) => setLocality(e.target.value)}
                        >
                          {KARNATAKA_LOCALITIES.map((loc) => (
                            <option key={loc} value={loc}>{loc}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="mb-3">
                      <label className="form-label small fw-semibold">{t.passwordLabel} *</label>
                      <div className="input-group">
                        <span className="input-group-text bg-white border-0 shadow-sm"><Lock size={16} /></span>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          className="form-control glass-input"
                          placeholder="Min 6 characters"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-glass-outline border-0"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {password && (
                        <div className="mt-1">
                          <div className="progress" style={{ height: '4px' }}>
                            <div className={`progress-bar ${pwStrength.color}`} style={{ width: `${pwStrength.score}%` }} />
                          </div>
                          <small className="text-muted" style={{ fontSize: '0.72rem' }}>
                            {t.passwordStrengthPrefix || 'Strength:'} <strong>{pwStrength.label}</strong>
                          </small>
                        </div>
                      )}
                    </div>

                    <div className="form-check small mb-3">
                      <input type="checkbox" id="legal-consent-check" required className="form-check-input" />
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

                    <button type="submit" disabled={submitting} className="btn btn-glass-primary w-100 fw-semibold py-2">
                      {submitting ? t.verifyingOtpBtn || 'Sending OTP...' : t.sendSignupOtpBtn || 'Send Verification OTP →'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="mb-4">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <label className="form-label small fw-semibold mb-0">{t.enterOtpLabel || 'Enter 6-Digit OTP'}</label>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-success text-decoration-none d-inline-flex align-items-center gap-1"
                          onClick={resetOtpFlow}
                        >
                          <ArrowLeft size={13} />
                          <span>{t.editDetailsBtn || 'Edit details'}</span>
                        </button>
                      </div>
                      <OtpDigitInput value={otpCode} onChange={setOtpCode} disabled={submitting} />
                      <div className="d-flex justify-content-between align-items-center mt-2 small text-muted">
                        <span>{t.otpExpiryHint || 'Valid for 5 minutes'}</span>
                        <button
                          type="button"
                          disabled={cooldown > 0 || submitting}
                          className="btn btn-link btn-sm p-0 text-success fw-semibold text-decoration-none d-inline-flex align-items-center gap-1"
                          onClick={() => handleRequestOtp('signup')}
                        >
                          <RefreshCw size={12} />
                          <span>
                            {cooldown > 0
                              ? `${t.resendInPrefix || 'Resend in'} ${cooldown}s`
                              : t.resendOtpBtn || 'Resend OTP'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <button type="submit" disabled={submitting} className="btn btn-glass-primary w-100 fw-semibold py-2">
                      {submitting ? t.verifyingOtpBtn || 'Creating account...' : t.verifyAndCreateAccountBtn || 'Verify OTP & Create Account'}
                    </button>
                  </>
                )}
              </form>
            )}

            {/* FORM 4: RESET PASSWORD VIA OTP */}
            {mode === 'reset' && (
              <form onSubmit={handleResetSubmit}>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">{t.emailOrMobile}</label>
                  <div className="input-group">
                    <span className="input-group-text bg-white border-0 shadow-sm"><Mail size={16} /></span>
                    <input
                      type="text"
                      required
                      disabled={otpSent}
                      className="form-control glass-input"
                      placeholder="Registered email or mobile"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </div>
                </div>

                {otpSent && (
                  <>
                    <div className="mb-3">
                      <label className="form-label small fw-semibold">{t.enterOtpLabel || 'Enter 6-Digit OTP'}</label>
                      <OtpDigitInput value={otpCode} onChange={setOtpCode} disabled={submitting} />
                      <div className="d-flex justify-content-end mt-1">
                        <button
                          type="button"
                          disabled={cooldown > 0 || submitting}
                          className="btn btn-link btn-sm p-0 text-success fw-semibold text-decoration-none"
                          onClick={() => handleRequestOtp('reset')}
                        >
                          {cooldown > 0
                            ? `${t.resendInPrefix || 'Resend in'} ${cooldown}s`
                            : t.resendOtpBtn || 'Resend OTP'}
                        </button>
                      </div>
                    </div>

                    <div className="mb-4">
                      <label className="form-label small fw-semibold">{t.newPasswordLabel || 'New Password'}</label>
                      <div className="input-group">
                        <span className="input-group-text bg-white border-0 shadow-sm"><Lock size={16} /></span>
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          className="form-control glass-input"
                          placeholder="Min 6 characters"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-glass-outline border-0"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button type="submit" disabled={submitting} className="btn btn-glass-primary w-100 fw-semibold py-2">
                  {submitting
                    ? t.verifyingOtpBtn || 'Updating...'
                    : otpSent
                      ? t.resetPasswordSubmitBtn || 'Reset Password & Sign In'
                      : t.sendResetOtpBtn || 'Send Password Reset OTP'}
                </button>
              </form>
            )}

            {/* Mobile Quick Demo Helper */}
            {mode === 'login' && loginMethod === 'password' && (
              <div className="d-lg-none mt-3 text-center">
                <button
                  type="button"
                  className="btn btn-link btn-sm text-muted text-decoration-none"
                  onClick={() => {
                    setIdentifier('ananya@bengaluru.in');
                    setPassword('krishi123');
                  }}
                >
                  {t.demoAutofillBtn || 'Fill Test Account'} (`ananya@bengaluru.in`)
                </button>
              </div>
            )}

            {/* Bottom Mode Switcher */}
            <div className="text-center mt-4 pt-3 border-top small">
              {mode === 'signup' ? (
                <span>
                  {t.alreadyRegistered}{' '}
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-success"
                    onClick={() => switchMode('login')}
                  >
                    {t.signIn}
                  </button>
                </span>
              ) : mode === 'reset' ? (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-success d-inline-flex align-items-center gap-1"
                  onClick={() => switchMode('login')}
                >
                  <ArrowLeft size={14} />
                  <span>{t.backToSignInBtn || 'Back to Sign In'}</span>
                </button>
              ) : (
                <span>
                  {t.newToKrishi}{' '}
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-success"
                    onClick={() => switchMode('signup')}
                  >
                    {t.createAccountBtn}
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

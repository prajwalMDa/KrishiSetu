import express from 'express';
import bcrypt from 'bcryptjs';
import { dbGet, dbRun, asyncRoute } from '../db.js';
import { authenticateToken, signAuthToken } from '../middleware/auth.js';
import {
  normalizeIdentifier,
  findUserByIdentifier,
  createAndSendOtp,
  verifyOtpCode
} from '../services/otp.js';

const router = express.Router();

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || null,
    role: row.role,
    locality: row.locality,
    rtcParcel: row.rtc_parcel,
    verified: Boolean(row.verified)
  };
}

/**
 * Sends a 6-digit OTP for login, signup verification, or password reset.
 */
router.post('/send-otp', asyncRoute(async (req, res) => {
  const { identifier, purpose = 'login' } = req.body || {};
  const normalizedPurpose = ['login', 'signup', 'reset'].includes(purpose) ? purpose : 'login';

  const { valid } = normalizeIdentifier(identifier);
  if (!valid) {
    return res.status(400).json({ error: 'Enter a valid email address or 10-digit Indian mobile number' });
  }

  const existingUser = await findUserByIdentifier(identifier);
  if ((normalizedPurpose === 'login' || normalizedPurpose === 'reset') && !existingUser) {
    return res.status(404).json({ error: 'No KrishiSetu account found for this email or mobile' });
  }
  if (normalizedPurpose === 'signup' && existingUser) {
    return res.status(409).json({ error: 'An account with this email or mobile already exists' });
  }

  try {
    const result = await createAndSendOtp({ rawIdentifier: identifier, purpose: normalizedPurpose });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Unable to send OTP right now',
      retryAfterSeconds: err.retryAfterSeconds
    });
  }
}));

/**
 * Signs an existing user in after verifying their 6-digit OTP.
 */
router.post('/verify-otp-login', asyncRoute(async (req, res) => {
  const { identifier, code, role } = req.body || {};

  try {
    await verifyOtpCode({ rawIdentifier: identifier, purpose: 'login', code });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message || 'Invalid OTP code' });
  }

  const row = await findUserByIdentifier(identifier);
  if (!row) {
    return res.status(404).json({ error: 'User account not found' });
  }

  if (role && ['consumer', 'farmer', 'admin'].includes(role) && role !== row.role) {
    await dbRun('UPDATE users SET role = ? WHERE id = ?', [role, row.id]);
    row.role = role;
  }

  const user = sanitizeUser(row);
  const token = signAuthToken(user);
  res.json({ token, user });
}));

/**
 * Creates a new account (verifies OTP when otpCode/requireOtp is supplied).
 */
router.post('/register', asyncRoute(async (req, res) => {
  const {
    name,
    email,
    phone = null,
    password,
    role = 'consumer',
    locality = 'Bengaluru, Karnataka',
    rtcParcel = null,
    otpCode = null,
    requireOtp = false
  } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email/mobile, and password are required' });
  }

  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long' });
  }

  const { normalized, channel } = normalizeIdentifier(email);
  const normalizedRole = ['consumer', 'farmer', 'admin'].includes(role) ? role : 'consumer';
  const normalizedEmail = normalized || String(email).trim().toLowerCase();
  const normalizedPhone = phone
    ? normalizeIdentifier(phone).normalized
    : channel === 'phone'
      ? normalizedEmail
      : null;

  if (requireOtp || otpCode) {
    try {
      await verifyOtpCode({ rawIdentifier: normalizedEmail, purpose: 'signup', code: otpCode });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ error: err.message || 'Signup OTP verification failed' });
    }
  }

  const existing = await findUserByIdentifier(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email or mobile already exists' });
  }

  const id = `${normalizedRole === 'farmer' ? 'farm' : 'user'}-${Date.now()}`;
  const passwordHash = bcrypt.hashSync(String(password), 10);

  await dbRun(
    `INSERT INTO users (id, name, email, phone, password_hash, role, locality, rtc_parcel, verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      id,
      String(name).trim(),
      normalizedEmail,
      normalizedPhone,
      passwordHash,
      normalizedRole,
      String(locality || 'Bengaluru, Karnataka').trim(),
      rtcParcel
    ]
  );

  const created = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
  const user = sanitizeUser(created);
  const token = signAuthToken(user);

  res.status(201).json({ token, user });
}));

/**
 * Signs in with email or mobile number + password.
 */
router.post('/login', asyncRoute(async (req, res) => {
  const { email, password, role } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: 'Email/mobile and password are required' });
  }

  const row = await findUserByIdentifier(email);
  if (!row) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const valid = bcrypt.compareSync(String(password), row.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  if (role && ['consumer', 'farmer', 'admin'].includes(role) && role !== row.role) {
    await dbRun('UPDATE users SET role = ? WHERE id = ?', [role, row.id]);
    row.role = role;
  }

  const user = sanitizeUser(row);
  const token = signAuthToken(user);

  res.json({ token, user });
}));

/**
 * Resets a user's password after verifying a reset OTP and returns a fresh session token.
 */
router.post('/reset-password', asyncRoute(async (req, res) => {
  const { identifier, code, newPassword } = req.body || {};

  if (!identifier || !code || !newPassword) {
    return res.status(400).json({ error: 'Email/mobile, 6-digit OTP, and new password are required' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long' });
  }

  try {
    await verifyOtpCode({ rawIdentifier: identifier, purpose: 'reset', code });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message || 'Invalid OTP code' });
  }

  const row = await findUserByIdentifier(identifier);
  if (!row) {
    return res.status(404).json({ error: 'Account not found' });
  }

  const nextHash = bcrypt.hashSync(String(newPassword), 10);
  await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, row.id]);

  const user = sanitizeUser(row);
  const token = signAuthToken(user);
  res.json({ reset: true, token, user });
}));

router.get('/me', authenticateToken, asyncRoute(async (req, res) => {
  const row = await dbGet('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!row) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json({ user: sanitizeUser(row) });
}));

export default router;

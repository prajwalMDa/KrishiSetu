import crypto from 'node:crypto';
import { dbGet, dbRun } from '../db.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 25 * 1000;
const MAX_OTP_ATTEMPTS = 5;

/**
 * Normalizes an email address or Indian mobile number into a canonical identifier.
 */
export function normalizeIdentifier(raw) {
  const value = String(raw || '').trim();
  if (!value) {
    return { normalized: '', channel: 'unknown', valid: false, rawDigits: '' };
  }

  if (value.includes('@')) {
    const email = value.toLowerCase();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    return { normalized: email, channel: 'email', valid, rawDigits: '' };
  }

  const digits = value.replace(/\D/g, '');
  let tenDigits = '';
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    tenDigits = digits;
  } else if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    tenDigits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    tenDigits = digits.slice(1);
  }

  if (tenDigits) {
    return {
      normalized: `+91${tenDigits}`,
      channel: 'phone',
      valid: true,
      rawDigits: tenDigits
    };
  }

  return { normalized: value.toLowerCase(), channel: 'unknown', valid: false, rawDigits: digits };
}

/**
 * Masks an email or phone number for user-facing OTP confirmation notices.
 */
export function maskIdentifier(normalized, channel) {
  if (channel === 'phone' && normalized.length >= 6) {
    return `${normalized.slice(0, 5)}••••${normalized.slice(-2)}`;
  }
  if (channel === 'email') {
    const [local, domain] = normalized.split('@');
    if (local && domain) {
      const visible = local.slice(0, 2);
      return `${visible}${'•'.repeat(Math.max(2, local.length - 2))}@${domain}`;
    }
  }
  return normalized;
}

/**
 * Looks up a user by email or mobile phone across both email and phone columns.
 */
export async function findUserByIdentifier(rawIdentifier) {
  const { normalized, channel, rawDigits } = normalizeIdentifier(rawIdentifier);
  if (!normalized) return null;

  if (channel === 'phone' && rawDigits) {
    return dbGet(
      'SELECT * FROM users WHERE LOWER(email) = ? OR phone = ? OR phone = ?',
      [normalized.toLowerCase(), normalized, rawDigits]
    );
  }

  return dbGet(
    'SELECT * FROM users WHERE LOWER(email) = ? OR phone = ?',
    [normalized.toLowerCase(), normalized]
  );
}

function hashOtp(normalized, purpose, code) {
  return crypto
    .createHash('sha256')
    .update(`${normalized}:${purpose}:${String(code).trim()}`)
    .digest('hex');
}

async function dispatchExternalOtp({ normalized, channel, code, purpose }) {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFrom = (process.env.RESEND_FROM_EMAIL || 'KrishiSetu <onboarding@resend.dev>').trim();
  if (channel === 'email' && resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendKey}`
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [normalized],
          subject: `KrishiSetu Verification Code: ${code}`,
          html: `<div style="font-family:sans-serif;padding:20px;"><h2>KrishiSetu Karnataka</h2><p>Your 6-digit ${purpose} OTP code is:</p><p style="font-size:28px;font-weight:800;letter-spacing:4px;color:#15803d;">${code}</p><p>Valid for 5 minutes. Do not share this code with anyone.</p></div>`
        }),
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) return 'email';
    } catch {
      // Fall back cleanly if external mail fails
    }
  }

  const fast2SmsKey = (process.env.FAST2SMS_API_KEY || '').trim();
  if (channel === 'phone' && fast2SmsKey) {
    try {
      const tenDigit = normalized.replace(/^\+91/, '');
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: fast2SmsKey
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: code,
          numbers: tenDigit
        }),
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) return 'sms';
    } catch {
      // Fall back cleanly if external SMS fails
    }
  }

  return 'demo';
}

/**
 * Generates, hashes, persists, and delivers a 6-digit OTP with resend cooldown enforcement.
 */
export async function createAndSendOtp({ rawIdentifier, purpose = 'login' }) {
  const { normalized, channel, valid } = normalizeIdentifier(rawIdentifier);
  if (!valid) {
    const err = new Error('Enter a valid email address or 10-digit Indian mobile number.');
    err.statusCode = 400;
    throw err;
  }

  const now = Date.now();
  const latest = await dbGet(
    `SELECT * FROM otp_codes
     WHERE identifier = ? AND purpose = ? AND consumed = 0
     ORDER BY created_at_ms DESC
     LIMIT 1`,
    [normalized, purpose]
  );

  if (latest && now - Number(latest.created_at_ms) < OTP_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((OTP_COOLDOWN_MS - (now - Number(latest.created_at_ms))) / 1000);
    const err = new Error(`Please wait ${retryAfterSeconds}s before requesting a new OTP.`);
    err.statusCode = 429;
    err.retryAfterSeconds = retryAfterSeconds;
    throw err;
  }

  // Invalidate any prior active OTPs for this identifier & purpose
  await dbRun(
    'UPDATE otp_codes SET consumed = 1 WHERE identifier = ? AND purpose = ? AND consumed = 0',
    [normalized, purpose]
  );

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtp(normalized, purpose, code);
  const id = `otp-${now}-${crypto.randomBytes(4).toString('hex')}`;
  const expiresAt = now + OTP_TTL_MS;

  await dbRun(
    `INSERT INTO otp_codes (id, identifier, purpose, code_hash, attempts, expires_at, consumed, created_at_ms)
     VALUES (?, ?, ?, ?, 0, ?, 0, ?)`,
    [id, normalized, purpose, codeHash, expiresAt, now]
  );

  const deliveryMode = await dispatchExternalOtp({ normalized, channel, code, purpose });

  return {
    sent: true,
    channel,
    normalizedIdentifier: normalized,
    maskedTarget: maskIdentifier(normalized, channel),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    mode: deliveryMode,
    ...(deliveryMode === 'demo' ? { devOtp: code } : {})
  };
}

/**
 * Verifies a 6-digit OTP in constant time, tracking failed attempts and expiry.
 */
export async function verifyOtpCode({ rawIdentifier, purpose = 'login', code }) {
  const { normalized, valid } = normalizeIdentifier(rawIdentifier);
  const cleanedCode = String(code || '').replace(/\D/g, '');
  if (!valid || cleanedCode.length !== 6) {
    const err = new Error('Please enter a valid 6-digit OTP code.');
    err.statusCode = 400;
    throw err;
  }

  const record = await dbGet(
    `SELECT * FROM otp_codes
     WHERE identifier = ? AND purpose = ? AND consumed = 0
     ORDER BY created_at_ms DESC
     LIMIT 1`,
    [normalized, purpose]
  );

  if (!record) {
    const err = new Error('No active OTP found. Please request a new OTP.');
    err.statusCode = 400;
    throw err;
  }

  if (Date.now() > Number(record.expires_at)) {
    await dbRun('UPDATE otp_codes SET consumed = 1 WHERE id = ?', [record.id]);
    const err = new Error('This OTP has expired. Please request a fresh code.');
    err.statusCode = 400;
    throw err;
  }

  if (Number(record.attempts) >= MAX_OTP_ATTEMPTS) {
    await dbRun('UPDATE otp_codes SET consumed = 1 WHERE id = ?', [record.id]);
    const err = new Error('Too many incorrect OTP attempts. Request a new code.');
    err.statusCode = 429;
    throw err;
  }

  const expectedBuf = Buffer.from(record.code_hash, 'utf8');
  const actualBuf = Buffer.from(hashOtp(normalized, purpose, cleanedCode), 'utf8');
  const match = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!match) {
    const nextAttempts = Number(record.attempts) + 1;
    await dbRun('UPDATE otp_codes SET attempts = ? WHERE id = ?', [nextAttempts, record.id]);
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    const err = new Error(
      remaining > 0
        ? `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
        : 'Too many incorrect OTP attempts. Request a new code.'
    );
    err.statusCode = 400;
    throw err;
  }

  await dbRun('UPDATE otp_codes SET consumed = 1 WHERE id = ?', [record.id]);
  return { verified: true, normalizedIdentifier: normalized };
}

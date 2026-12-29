import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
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

function buildOtpEmailTemplate({ code, purpose }) {
  const meta =
    purpose === 'signup'
      ? {
          badge: 'NEW ACCOUNT VERIFICATION',
          title: 'Verify your KrishiSetu account',
          action: 'complete your new KrishiSetu Karnataka registration',
          subject: `${code} is your KrishiSetu registration OTP`
        }
      : purpose === 'reset'
        ? {
            badge: 'PASSWORD RESET SECURITY',
            title: 'Reset your password',
            action: 'confirm your KrishiSetu password reset request',
            subject: `${code} is your KrishiSetu password reset OTP`
          }
        : {
            badge: 'ONE-TIME SIGN IN CODE',
            title: 'Sign in to KrishiSetu',
            action: 'sign in to your KrishiSetu Karnataka account',
            subject: `${code} is your KrishiSetu sign-in code`
          };

  const text = `KrishiSetu Karnataka — ${meta.title}\n\nYour 6-digit verification code to ${meta.action}: ${code}\n\nThis code expires in 5 minutes. Never share this OTP with anyone.\nHelpdesk: krishisetu.helpdesk@gmail.com | https://krishi-setu-jet.vercel.app`;

  const farmBgUrl = 'https://krishi-setu-jet.vercel.app/bg-karnataka-farm.jpg';
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${meta.subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#14532d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#142017;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    Your KrishiSetu 6-digit OTP is ${code}. Valid for 5 minutes.
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" background="${farmBgUrl}" style="background-color:#14532d;background-image:linear-gradient(rgba(11,52,28,0.52),rgba(15,61,33,0.62)),url('${farmBgUrl}');background-size:cover;background-position:center;padding:34px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:500px;background-color:#ffffff;background-color:rgba(255,255,255,0.96);border-radius:16px;overflow:hidden;border:1px solid #d1e7d8;box-shadow:0 16px 36px rgba(0,0,0,0.22);">
          <!-- Clean White Brand Header -->
          <tr>
            <td style="background-color:#ffffff;padding:20px 26px;border-bottom:1px solid #e2ece5;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="width:36px;height:36px;background-color:#15803d;border-radius:9px;text-align:center;vertical-align:middle;font-weight:900;font-size:14px;color:#ffffff;letter-spacing:-0.5px;">
                          KS
                        </td>
                        <td style="padding-left:11px;vertical-align:middle;">
                          <div style="color:#0f3d21;font-size:18px;font-weight:800;letter-spacing:-0.3px;line-height:1.15;">
                            KrishiSetu
                          </div>
                          <div style="color:#475569;font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;margin-top:2px;">
                            Karnataka Agri Network
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:4px 10px;background-color:#dcfce7;border:1px solid #86efac;border-radius:999px;color:#166534;font-size:10px;font-weight:700;letter-spacing:0.6px;">
                      OTP SECURITY
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:26px 26px 22px;">
              <div style="display:inline-block;padding:4px 10px;background-color:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:0.5px;margin-bottom:10px;">
                ${meta.badge}
              </div>
              <h1 style="margin:0 0 8px;font-size:21px;font-weight:800;color:#0f2e1c;line-height:1.25;">
                ${meta.title}
              </h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
                Namaskara! Enter this 6-digit verification code to ${meta.action}.
              </p>

              <!-- Highlighted OTP Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;margin-bottom:18px;">
                <tr>
                  <td style="padding:20px 16px;text-align:center;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#15803d;margin-bottom:8px;">
                      Your Verification Code
                    </div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:9px;color:#0f3d21;padding-left:9px;line-height:1.2;">
                      ${code}
                    </div>
                    <div style="margin-top:8px;font-size:12px;color:#166534;font-weight:600;">
                      Valid for 5 minutes &bull; Single-use only
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Tip Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;margin-bottom:20px;">
                <tr>
                  <td style="padding:11px 14px;font-size:12px;line-height:1.5;color:#78350f;">
                    <strong>Security notice:</strong> Never share this OTP with anyone. KrishiSetu staff will never ask for this code.
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <a href="https://krishi-setu-jet.vercel.app/login" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 22px;background-color:#15803d;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:9px;">
                      Return to KrishiSetu Login &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8faf9;border-top:1px solid #e2ece5;padding:14px 26px;text-align:center;">
              <div style="font-size:12px;font-weight:600;color:#1e5235;margin-bottom:4px;">
                KrishiSetu Karnataka &bull; 0% Brokerage Direct Farm Market
              </div>
              <div style="font-size:11px;color:#64748b;line-height:1.5;">
                Helpdesk: <a href="mailto:krishisetu.helpdesk@gmail.com" style="color:#15803d;text-decoration:none;font-weight:600;">krishisetu.helpdesk@gmail.com</a> &bull; Toll-Free: 1800-425-3553
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: meta.subject, text, html };
}

async function sendEmailViaGmail({ to, code, purpose }) {
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const user = (process.env.GMAIL_USER || (pass ? 'krishisetu.helpdesk@gmail.com' : '')).trim();
  if (!user || !pass) return { attempted: false };

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });

  const { subject, text, html } = buildOtpEmailTemplate({ code, purpose });

  await transporter.sendMail({
    from: `KrishiSetu Karnataka <${user}>`,
    to,
    subject,
    text,
    html
  });

  return { attempted: true, ok: true, mode: 'email' };
}

async function dispatchExternalOtp({ normalized, channel, code, purpose }) {
  const isTestHarness = process.env.DB_PATH === ':memory:' || process.env.NODE_ENV === 'test';

  if (channel === 'email') {
    const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    if (gmailPass) {
      try {
        const res = await sendEmailViaGmail({ to: normalized, code, purpose });
        if (res.ok) return { mode: 'email' };
      } catch (err) {
        const sendErr = new Error(
          `Gmail SMTP failed: ${err?.message || 'Check GMAIL_USER and GMAIL_APP_PASSWORD.'}`
        );
        sendErr.statusCode = 502;
        throw sendErr;
      }
    }

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const resendFrom = (process.env.RESEND_FROM_EMAIL || 'KrishiSetu <onboarding@resend.dev>').trim();
    if (resendKey) {
      const { subject, html } = buildOtpEmailTemplate({ code, purpose });
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendKey}`
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [normalized],
          subject,
          html
        }),
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) return { mode: 'email' };
      const errBody = await res.json().catch(() => ({}));
      const mailErr = new Error(errBody?.message || 'Unable to deliver email OTP via Resend.');
      mailErr.statusCode = 502;
      throw mailErr;
    }

    if (isTestHarness) {
      return { mode: 'demo', devOtp: code };
    }

    const uncfgErr = new Error(
      'Email OTP delivery is not configured yet. Add GMAIL_USER and GMAIL_APP_PASSWORD (or RESEND_API_KEY) in Vercel Environment Variables.'
    );
    uncfgErr.statusCode = 503;
    throw uncfgErr;
  }

  if (channel === 'phone') {
    const fast2SmsKey = (process.env.FAST2SMS_API_KEY || '').trim();
    if (fast2SmsKey) {
      const tenDigit = normalized.replace(/^\+91/, '');
      const route = (process.env.FAST2SMS_ROUTE || 'otp').trim();
      const payload =
        route === 'q'
          ? {
              route: 'q',
              message: `Your KrishiSetu verification OTP is ${code}. Valid for 5 minutes.`,
              numbers: tenDigit
            }
          : {
              route: 'otp',
              variables_values: code,
              numbers: tenDigit
            };

      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: fast2SmsKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.return !== false) {
        return { mode: 'sms' };
      }

      const smsErr = new Error(
        data?.message || 'Fast2SMS failed to send SMS OTP. Check FAST2SMS_API_KEY and account balance.'
      );
      smsErr.statusCode = 502;
      throw smsErr;
    }

    if (isTestHarness) {
      return { mode: 'demo', devOtp: code };
    }

    const uncfgErr = new Error(
      'SMS OTP delivery is not configured yet. Add FAST2SMS_API_KEY in Vercel Environment Variables (or sign in with Email OTP).'
    );
    uncfgErr.statusCode = 503;
    throw uncfgErr;
  }

  if (isTestHarness) {
    return { mode: 'demo', devOtp: code };
  }

  const err = new Error('Enter a valid email address or 10-digit Indian mobile number.');
  err.statusCode = 400;
  throw err;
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

  let delivery;
  try {
    delivery = await dispatchExternalOtp({ normalized, channel, code, purpose });
  } catch (err) {
    // Invalidate OTP record if real delivery failed so user isn't stuck on cooldown
    await dbRun('UPDATE otp_codes SET consumed = 1 WHERE id = ?', [id]);
    throw err;
  }

  return {
    sent: true,
    channel,
    normalizedIdentifier: normalized,
    maskedTarget: maskIdentifier(normalized, channel),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    mode: delivery.mode,
    ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {})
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

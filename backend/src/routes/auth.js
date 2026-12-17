import express from 'express';
import bcrypt from 'bcryptjs';
import { dbGet, dbRun, asyncRoute } from '../db.js';
import { authenticateToken, signAuthToken } from '../middleware/auth.js';

const router = express.Router();

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    locality: row.locality,
    rtcParcel: row.rtc_parcel,
    verified: Boolean(row.verified)
  };
}

router.post('/register', asyncRoute(async (req, res) => {
  const { name, email, password, role = 'consumer', locality = 'Bengaluru, Karnataka', rtcParcel = null } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email/phone, and password are required' });
  }

  const normalizedRole = ['consumer', 'farmer', 'admin'].includes(role) ? role : 'consumer';
  const normalizedEmail = String(email).trim().toLowerCase();

  const existing = await dbGet('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email or mobile already exists' });
  }

  const id = `${normalizedRole === 'farmer' ? 'farm' : 'user'}-${Date.now()}`;
  const passwordHash = bcrypt.hashSync(String(password), 10);

  await dbRun(
    `INSERT INTO users (id, name, email, password_hash, role, locality, rtc_parcel, verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    [id, String(name).trim(), normalizedEmail, passwordHash, normalizedRole, locality, rtcParcel]
  );

  const created = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
  const user = sanitizeUser(created);
  const token = signAuthToken(user);

  res.status(201).json({ token, user });
}));

router.post('/login', asyncRoute(async (req, res) => {
  const { email, password, role } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: 'Email/mobile and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const row = await dbGet('SELECT * FROM users WHERE email = ?', [normalizedEmail]);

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

router.get('/me', authenticateToken, asyncRoute(async (req, res) => {
  const row = await dbGet('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!row) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json({ user: sanitizeUser(row) });
}));

export default router;

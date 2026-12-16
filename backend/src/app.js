import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initializeDatabase } from './db.js';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import marketRoutes from './routes/market.js';
import chatRoutes from './routes/chat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load optional .env / .env.local files cleanly via Node's built-in loader
for (const envCandidate of [
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../.env.local'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../.env.local')
]) {
  if (fs.existsSync(envCandidate) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envCandidate);
    } catch {
      // ignore malformed or unreadable local env file
    }
  }
}

// Initialize SQLite schema & Karnataka seed data
initializeDatabase();

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'KrishiSetu Karnataka Backend',
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/market', marketRoutes);
app.use('/api/chat', chatRoutes);

// Serve built frontend static assets when running standalone server
if (!process.env.VERCEL) {
  const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDistDir)) {
    app.use(express.static(frontendDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      res.sendFile(path.join(frontendDistDir, 'index.html'));
    });
  }
}

export default app;

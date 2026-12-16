import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const outputDir = path.join(rootDir, '.vercel', 'output');
const staticDir = path.join(outputDir, 'static');
const funcDir = path.join(outputDir, 'functions', 'api.func');

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(staticDir, { recursive: true });
fs.mkdirSync(funcDir, { recursive: true });

// 1. Top-level Build Output API v3 config
fs.writeFileSync(
  path.join(outputDir, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api/(.*)$', dest: '/api' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' }
      ]
    },
    null,
    2
  )
);

// 2. Copy Vite static frontend build -> .vercel/output/static
const frontendDist = path.join(rootDir, 'frontend', 'dist');
if (!fs.existsSync(frontendDist)) {
  throw new Error('frontend/dist not found. Run npm run build in frontend/ first.');
}
fs.cpSync(frontendDist, staticDir, { recursive: true });

// 3. Configure serverless API function (.vercel/output/functions/api.func)
fs.writeFileSync(
  path.join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs24.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: true
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(funcDir, 'package.json'),
  JSON.stringify(
    {
      type: 'module'
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(funcDir, 'index.mjs'),
  "import app from './backend/src/app.js';\nexport default app;\n"
);

// Copy backend/src (excluding local SQLite data folder) and backend/node_modules
fs.cpSync(path.join(rootDir, 'backend', 'src'), path.join(funcDir, 'backend', 'src'), {
  recursive: true,
  filter: (src) => !src.includes(`${path.sep}data`)
});
fs.cpSync(path.join(rootDir, 'backend', 'node_modules'), path.join(funcDir, 'node_modules'), {
  recursive: true,
  filter: (src) => !src.includes(`${path.sep}.bin`)
});

console.log('Generated .vercel/output cleanly.');

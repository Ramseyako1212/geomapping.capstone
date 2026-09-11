import dotenv from 'dotenv';

// Load environment variables FIRST - before any other imports
dotenv.config();

import { validateEnv, getCorsOrigins, getRateLimitConfig, isLocalDevOrigin } from './config/env';
validateEnv();

import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRouter from './routes/auth';
import customerRouter from './routes/customers';
import ownerRouter from './routes/owners';
import adminRouter from './routes/admin';
import mapsRouter from './routes/maps';
import ownerQueueRouter from './routes/owner-queue';
import ownerStaffRouter from './routes/owner-staff';
import ownerShopRouter from './routes/owner-shop';
import bookingsRouter from './routes/bookings';
import rewardsRouter from './routes/rewards';
import profileRouter from './routes/profile';
import notificationsRouter from './routes/notifications';
import feedbacksRouter from './routes/feedbacks';
import { errorHandler } from './middleware/auth';
import { queueWorker } from './services/queue-worker';
import { preloadLexicons } from './utils/csv-loader';
import { Bonjour } from 'bonjour-service';
import { maintenanceMiddleware } from './middleware/maintenance';
import { rateLimitApi, resetAuthRateLimitStores, isAuthRateLimitDisabled } from './middleware/rateLimit';
import { safeRequestLog } from './middleware/requestLog';
import fs from 'fs';

if (isAuthRateLimitDisabled()) {
  resetAuthRateLimitStores();
  console.log('[rate-limit] Auth login/register limits are OFF (capstone testing mode).');
}

const app = express();
const PORT = process.env.PORT || 3001;

const corsOrigins = getCorsOrigins();

const PWA_DIR = process.env.PWA_DIR
  || path.resolve(__dirname, '../../../apps/mobile-app/build/web');
const PWA_INDEX = path.join(PWA_DIR, 'index.html');
const pwaEnabled = process.env.SERVE_PWA !== 'false' && fs.existsSync(PWA_INDEX);

function resolveGoogleCallbackFile(filename: 'google-auth-callback.html' | 'google-auth-callback.js'): string | null {
  const candidates = [
    path.resolve(__dirname, '../public', filename),
    path.resolve(__dirname, '../../../apps/mobile-app/web', filename),
    path.join(PWA_DIR, filename),
  ];
  return candidates.find((filePath) => fs.existsSync(filePath)) || null;
}

/** Flutter web needs unsafe-eval + gstatic CanvasKit; default Helmet CSP blocks startup. */
const flutterPwaCsp = pwaEnabled
  ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-eval'",
          "'wasm-unsafe-eval'",
          'https://www.gstatic.com',
          'https://accounts.google.com',
          'https://apis.google.com',
        ],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: [
          "'self'",
          'https://www.gstatic.com',
          'https://fonts.googleapis.com',
          'https://fonts.gstatic.com',
          'https://*.google.com',
          'https://accounts.google.com',
          'https://oauth2.googleapis.com',
          'https://tile.openstreetmap.org',
          'https://*.openstreetmap.org',
          'https://*.arcgisonline.com',
          'https://server.arcgisonline.com',
          'https://*.cartocdn.com',
          'https://basemaps.cartocdn.com',
          'https://*.supabase.co',
          'https://*.ngrok-free.dev',
          'https://*.ngrok.app',
        ],
        frameSrc: ["'self'", 'https://accounts.google.com'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    }
  : undefined;

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: flutterPwaCsp,
  })
);

// CORS — allowlist only (set CORS_ORIGINS in production)
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (corsOrigins.includes(origin)) return callback(null, true);
      if (isLocalDevOrigin(origin)) return callback(null, true);
      if (process.env.NODE_ENV !== 'production') return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

/** Large base64 photo uploads use route-level parsers (28mb) — skip the global 100kb limit. */
const LARGE_JSON_UPLOAD_PATHS = new Set([
  '/api/admin/infrastructure/upload-photo',
  '/api/owners/upload-document',
  '/api/auth/upload-profile-photo',
]);

const isLargeJsonUpload = (req: express.Request) =>
  req.method === 'POST' && LARGE_JSON_UPLOAD_PATHS.has(req.path);

const jsonDefault = express.json({ limit: '100kb' });
const urlencodedDefault = express.urlencoded({ extended: true, limit: '100kb' });

app.use((req, res, next) => {
  if (isLargeJsonUpload(req)) return next();
  return jsonDefault(req, res, next);
});
app.use((req, res, next) => {
  if (isLargeJsonUpload(req)) return next();
  return urlencodedDefault(req, res, next);
});

app.use(safeRequestLog);

app.use(maintenanceMiddleware);

// Request rate limit — every /api call (auth has additional login limits in routes/auth.ts)
app.use('/api', rateLimitApi);

// Routes
app.use('/api/auth', authRouter);
app.use('/api/customers', customerRouter);
app.use('/api/owners', ownerRouter);
app.use('/api/admin', adminRouter);
app.use('/api/maps', mapsRouter);
app.use('/api/owner/queue', ownerQueueRouter);
app.use('/api/owner/staff', ownerStaffRouter);
app.use('/api/owner/shop', ownerShopRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/feedbacks', feedbacksRouter);




// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'Backend is running',
    authRateLimits: isAuthRateLimitDisabled() ? 'off' : 'on',
  });
});

function sendGoogleCallback(
  res: express.Response,
  filename: 'google-auth-callback.html' | 'google-auth-callback.js'
) {
  const file = resolveGoogleCallbackFile(filename);
  if (!file) {
    return res.status(404).json({
      error: 'Google auth callback is not installed on this server',
    });
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.sendFile(file);
}

// Always available — PWA and `flutter run -d chrome` both redirect here.
app.get('/google-auth-callback.html', (_req, res) =>
  sendGoogleCallback(res, 'google-auth-callback.html')
);
app.get('/google-auth-callback.js', (_req, res) =>
  sendGoogleCallback(res, 'google-auth-callback.js')
);

// ── Serve the Flutter PWA from the same origin ────────────────────────────
// Same backend serves both the API and the installable web app, so the user
// only needs one command and one URL. CORS preflight is avoided because the
// PWA calls the API on its own origin (configure with API_BASE_URL=/api at
// build time). Auto-detected: if apps/mobile-app/build/web/index.html exists,
// it gets served. Override with PWA_DIR or disable with SERVE_PWA=false.
if (pwaEnabled) {
  app.use(
    express.static(PWA_DIR, {
      maxAge: '1h',
      index: 'index.html',
      setHeaders(res, filePath) {
        if (
          filePath.endsWith('index.html') ||
          filePath.endsWith('flutter_bootstrap.js') ||
          filePath.endsWith('google-auth-callback.html') ||
          filePath.endsWith('google-auth-callback.js')
        ) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );

  // SPA fallback: any non-/api path returns index.html so Flutter's router
  // handles deep links like /dashboard, /booking/123, etc.
  app.get(/^\/(?!api\/|health$|google-auth-callback).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(PWA_INDEX);
  });

  console.log(`🌐 PWA served from ${PWA_DIR}`);
  console.log(`   Open http://localhost:${PORT} in any browser.`);
} else if (process.env.SERVE_PWA === 'false') {
  console.log('ℹ️  PWA hosting disabled (SERVE_PWA=false).');
} else {
  console.log(`ℹ️  No PWA build found. Run "npm run build:pwa" once to generate it.`);
}

// Error handling middleware
app.use(errorHandler);

// Start server
const server = app.listen(Number(PORT), '0.0.0.0', () => {
  const rl = getRateLimitConfig();
  console.log(`🚀 Server is running on http://0.0.0.0:${PORT}`);
  console.log(`📝 API available at http://0.0.0.0:${PORT}/api/auth`);
  const localOrigin = `http://localhost:${PORT}`;
  console.log('🔐 PWA / web Google Sign-In — Web client in Google Cloud Console:');
  console.log(`   Authorized JavaScript origins: ${localOrigin}`);
  console.log(`   Authorized redirect URIs: ${localOrigin}/google-auth-callback.html`);
  const ngrokHint = process.env.NGROK_DOMAIN?.trim();
  if (ngrokHint) {
    const ngrokOrigin = ngrokHint.startsWith('http') ? ngrokHint : `https://${ngrokHint}`;
    console.log(`   (+ ngrok) origins: ${ngrokOrigin}`);
    console.log(`   (+ ngrok) redirect: ${ngrokOrigin}/google-auth-callback.html`);
  }
  console.log(
    `🛡️  Rate limit: ${rl.maxRequests} requests per ${rl.windowMs / 1000}s per IP on /api/*`
  );
  
  // Initialize background workers
  queueWorker.start();

  // Preload CSV lexicons into memory for fast rule-based analysis
  preloadLexicons();

  // Start mDNS broadcasting for mobile app discovery
  try {
    const bonjour = new Bonjour();
    bonjour.publish({
      name: 'Capstone-API-Server',
      type: 'http',
      protocol: 'tcp',
      port: Number(PORT),
      txt: { path: '/api' }
    });
    console.log(`📡 mDNS service "Capstone-API-Server._http._tcp" is broadcasting on port ${PORT}`);
  } catch (err) {
    console.error('❌ Failed to start mDNS broadcasting:', err);
  }
});

// ── Port-conflict guard ───────────────────────────────────────────────────────
// Catches EADDRINUSE so the process exits with a helpful message instead of
// crashing silently and leaving a "zombie" listener on the port.
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌  Port ${PORT} is already in use.`);
    console.error(`   Run the following command to free it, then restart:`);
    console.error(`   npx kill-port ${PORT}\n`);
  } else {
    console.error('❌  Server error:', err);
  }
  process.exit(1);
});

// ── Unhandled promise rejections ──────────────────────────────────────────────
process.on('unhandledRejection', (reason) => {
  console.error('❌  Unhandled Promise Rejection:', reason);
});

// Graceful shutdown handlers
const shutdown = () => {
  console.log('🛑 Received kill signal, shutting down gracefully...');
  server.close(() => {
    console.log('✅ Closed out remaining connections.');
    process.exit(0);
  });

  // Force close after 10s
  setTimeout(() => {
    console.error('❌ Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export default app;

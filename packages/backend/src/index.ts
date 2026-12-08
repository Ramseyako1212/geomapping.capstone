import dotenv from 'dotenv';

// Load environment variables FIRST - before any other imports
dotenv.config();

import {
  validateEnv,
  getCorsOrigins,
  getRateLimitConfig,
  isAllowedCorsOrigin,
} from './config/env';
validateEnv();

import path from 'path';
import http from 'http';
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
import { pwaPasswordResetRedirect } from './utils/password-reset';
import fs from 'fs';

if (isAuthRateLimitDisabled()) {
  resetAuthRateLimitStores();
  console.log('[rate-limit] Auth login/register limits are OFF (capstone testing mode).');
}

const app = express();
const PORT = process.env.PORT || 3001;

const corsOrigins = getCorsOrigins();

const PWA_DIR =
  process.env.PWA_DIR ||
  [
    path.resolve(__dirname, '../public'),
    path.resolve(__dirname, '../pwa'),
    path.resolve(__dirname, '../../../apps/mobile-app/build/web'),
  ].find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
  path.resolve(__dirname, '../pwa');
const PWA_INDEX = path.join(PWA_DIR, 'index.html');
const pwaEnabled = process.env.SERVE_PWA !== 'false' && fs.existsSync(PWA_INDEX);

type GoogleAuthPublicFile =
  | 'google-auth-callback.html'
  | 'google-auth-callback.js'
  | 'google-auth-bridge.js'
  | 'google-sign-in.html'
  | 'google-sign-in.js';

function resolveGoogleAuthPublicFile(filename: GoogleAuthPublicFile): string | null {
  const candidates = [
    path.resolve(__dirname, '../public', filename),
    path.resolve(__dirname, '../../../apps/mobile-app/web', filename),
    path.join(PWA_DIR, filename),
  ];
  return candidates.find((filePath) => fs.existsSync(filePath)) || null;
}

/** Android APK friends can download from the PWA login / welcome screen. */
function resolveApkDownloadPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../public/WashQueue-release.apk'),
    path.resolve(__dirname, '../public/WashQueue.apk'),
    path.resolve(__dirname, '../../../WashQueue-release.apk'),
    path.resolve(__dirname, '../../../WashQueue.apk'),
    path.resolve(__dirname, '../../../apps/mobile-app/build/app/outputs/flutter-apk/app-release.apk'),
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
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://accounts.google.com',
          'https://www.gstatic.com',
        ],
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
          'wss://*.supabase.co',
          'https://i.pravatar.cc',
          'https://*.fly.dev',
          'https://*.ngrok-free.dev',
          'https://*.ngrok.app',
        ],
        frameSrc: ["'self'", 'https://accounts.google.com', 'https://www.google.com'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    }
  : undefined;

app.use((req, res, next) => {
  if (req.path === '/admin' || req.path.startsWith('/admin/')) return next();
  return helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // GIS / Google redirect needs popups-or-redirects; default same-origin breaks web Google login.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    // Helmet 8 defaults to no-referrer. OSMF (and similar tile CDNs) require a
    // Referer; the old default produced "Access blocked" map tiles on the PWA.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: flutterPwaCsp,
  })(req, res, next);
});

// CORS — allowlist only (set CORS_ORIGINS in production)
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || isAllowedCorsOrigin(origin, corsOrigins)) {
        return callback(null, true);
      }
      if (process.env.NODE_ENV !== 'production') return callback(null, true);
      console.warn(`[cors] blocked origin: ${origin}`);
      // false (not Error): browser still blocks, but we don't turn it into a 500 JSON body.
      return callback(null, false);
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
  if (req.path === '/admin' || req.path.startsWith('/admin/')) return next();
  if (isLargeJsonUpload(req)) return next();
  return jsonDefault(req, res, next);
});
app.use((req, res, next) => {
  if (req.path === '/admin' || req.path.startsWith('/admin/')) return next();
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

function sendGoogleAuthPublicFile(res: express.Response, filename: GoogleAuthPublicFile) {
  const file = resolveGoogleAuthPublicFile(filename);
  if (!file) {
    return res.status(404).json({
      error: 'Google sign-in page is not installed on this server',
    });
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (filename.startsWith('google-sign-in') || filename === 'google-auth-bridge.js') {
    res.setHeader(
      'Permissions-Policy',
      'identity-credentials-get=(self "https://accounts.google.com")'
    );
  }
  return res.sendFile(file);
}

// PWA Google sign-in (GIS id_token) + local OAuth callback fallback.
app.get('/google-sign-in.html', (_req, res) => sendGoogleAuthPublicFile(res, 'google-sign-in.html'));
app.get('/google-sign-in.js', (_req, res) => sendGoogleAuthPublicFile(res, 'google-sign-in.js'));
app.get('/google-auth-bridge.js', (_req, res) => sendGoogleAuthPublicFile(res, 'google-auth-bridge.js'));
app.get('/google-auth-callback.html', (_req, res) =>
  sendGoogleAuthPublicFile(res, 'google-auth-callback.html')
);
app.get('/google-auth-callback.js', (_req, res) =>
  sendGoogleAuthPublicFile(res, 'google-auth-callback.js')
);

app.use(
  '/branding',
  express.static(path.resolve(__dirname, '../public/branding'), {
    maxAge: '7d',
    fallthrough: false,
  })
);

// PWA "Download App" → landing page, then the Android APK.
app.get('/download', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.sendFile(path.resolve(__dirname, '../public/download.html'));
});
app.get('/download/start.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.type('application/javascript');
  return res.sendFile(path.resolve(__dirname, '../public/download.js'));
});
app.get(
  [
    '/download/WashQueue.apk',
    '/download/WashQueue-release.apk',
    '/download/app',
    '/WashQueue.apk',
    '/WashQueue-release.apk',
  ],
  (_req, res) => {
  const apk = resolveApkDownloadPath();
  if (!apk) {
    return res.status(404).json({
      error: 'Android APK is not available on this server yet',
      hint: 'Build apps/mobile-app release APK and copy it to packages/backend/public/WashQueue-release.apk',
    });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="WashQueue-v2.0.3.apk"');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.sendFile(apk);
});

// Shareable ngrok URL: /admin -> Next.js admin-web on :3000
function proxyToAdmin(req: express.Request, res: express.Response) {
  const headers: http.OutgoingHttpHeaders = { ...req.headers };
  delete headers.connection;
  delete headers['content-length'];
  if (typeof req.headers.host === 'string') {
    headers['x-forwarded-host'] = req.headers.host;
    headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';
  }
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: 3000,
      path: req.originalUrl,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );
  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({
        error: 'Admin dashboard is not running on port 3000',
        detail: err.message,
      });
    } else {
      res.end();
    }
  });
  req.pipe(proxyReq);
}

const ADMIN_PUBLIC_URL = (process.env.ADMIN_URL || '').replace(/\/$/, '');

app.use((req, res, next) => {
  if (req.path === '/admin' || req.path.startsWith('/admin/')) {
    if (ADMIN_PUBLIC_URL) {
      return res.redirect(302, `${ADMIN_PUBLIC_URL}${req.originalUrl}`);
    }
    return proxyToAdmin(req, res);
  }
  return next();
});

// ── Serve the Flutter PWA from the same origin ────────────────────────────
// Same backend serves both the API and the installable web app, so the user
// only needs one command and one URL. CORS preflight is avoided because the
// PWA calls the API on its own origin (configure with API_BASE_URL=/api at
// build time). Auto-detected: if apps/mobile-app/build/web/index.html exists,
// it gets served. Override with PWA_DIR or disable with SERVE_PWA=false.
if (pwaEnabled) {
  app.get('/forgot-password', (_req, res) => {
    res.redirect(302, pwaPasswordResetRedirect('/forgot-password'));
  });
  app.get('/reset-password', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    res.redirect(302, pwaPasswordResetRedirect('/reset-password', token || null));
  });
  app.get('/verify-email', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const email = typeof req.query.email === 'string' ? req.query.email : '';
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (email) params.set('email', email);
    const qs = params.toString() ? `?${params.toString()}` : '';
    res.redirect(302, `/#/otp-verification${qs}`);
  });

  app.use(
    express.static(PWA_DIR, {
      maxAge: '1h',
      index: 'index.html',
      setHeaders(res, filePath) {
        if (
          filePath.endsWith('index.html') ||
          filePath.endsWith('flutter_bootstrap.js') ||
          filePath.endsWith('flutter.js') ||
          filePath.endsWith('main.dart.js') ||
          filePath.endsWith('google-auth-callback.html') ||
          filePath.endsWith('google-auth-callback.js') ||
          filePath.endsWith('google-auth-bridge.js') ||
          filePath.endsWith('google-sign-in.html') ||
          filePath.endsWith('google-sign-in.js')
        ) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );

  // SPA fallback: any non-/api path returns index.html so Flutter's router
  // handles deep links like /dashboard, /booking/123, etc.
  app.get(/^\/(?!api\/|health$|download(?:\/|$)|google-auth-callback|google-auth-bridge|google-sign-in|branding(?:\/|$)|admin(?:\/|$)).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(PWA_INDEX);
  });

  console.log(`🌐 PWA served from ${PWA_DIR}`);
  console.log(`   Open http://localhost:${PORT} in any browser.`);
  if (resolveApkDownloadPath()) {
    console.log(`📱 Android APK: http://localhost:${PORT}/download/WashQueue.apk`);
  } else {
    console.log('ℹ️  No APK found for /download/WashQueue.apk yet.');
  }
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
  console.log(`   Authorized JavaScript origins: ${localOrigin}, https://washqueue.online`);
  console.log(`   Authorized redirect URIs (local fallback): ${localOrigin}/google-auth-callback.html`);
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

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
// Load environment variables FIRST - before any other imports
dotenv_1.default.config();
const env_1 = require("./config/env");
(0, env_1.validateEnv)();
const path_1 = __importDefault(require("path"));
const http_1 = __importDefault(require("http"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const auth_1 = __importDefault(require("./routes/auth"));
const customers_1 = __importDefault(require("./routes/customers"));
const owners_1 = __importDefault(require("./routes/owners"));
const admin_1 = __importDefault(require("./routes/admin"));
const maps_1 = __importDefault(require("./routes/maps"));
const owner_queue_1 = __importDefault(require("./routes/owner-queue"));
const owner_staff_1 = __importDefault(require("./routes/owner-staff"));
const owner_shop_1 = __importDefault(require("./routes/owner-shop"));
const bookings_1 = __importDefault(require("./routes/bookings"));
const rewards_1 = __importDefault(require("./routes/rewards"));
const profile_1 = __importDefault(require("./routes/profile"));
const notifications_1 = __importDefault(require("./routes/notifications"));
const feedbacks_1 = __importDefault(require("./routes/feedbacks"));
const auth_2 = require("./middleware/auth");
const queue_worker_1 = require("./services/queue-worker");
const csv_loader_1 = require("./utils/csv-loader");
const bonjour_service_1 = require("bonjour-service");
const maintenance_1 = require("./middleware/maintenance");
const rateLimit_1 = require("./middleware/rateLimit");
const requestLog_1 = require("./middleware/requestLog");
const password_reset_1 = require("./utils/password-reset");
const fs_1 = __importDefault(require("fs"));
if ((0, rateLimit_1.isAuthRateLimitDisabled)()) {
    (0, rateLimit_1.resetAuthRateLimitStores)();
    console.log('[rate-limit] Auth login/register limits are OFF (capstone testing mode).');
}
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3001;
const corsOrigins = (0, env_1.getCorsOrigins)();
const PWA_DIR = process.env.PWA_DIR ||
    [
        path_1.default.resolve(__dirname, '../public'),
        path_1.default.resolve(__dirname, '../pwa'),
        path_1.default.resolve(__dirname, '../../../apps/mobile-app/build/web'),
    ].find((dir) => fs_1.default.existsSync(path_1.default.join(dir, 'index.html'))) ||
    path_1.default.resolve(__dirname, '../pwa');
const PWA_INDEX = path_1.default.join(PWA_DIR, 'index.html');
const pwaEnabled = process.env.SERVE_PWA !== 'false' && fs_1.default.existsSync(PWA_INDEX);
function resolveGoogleAuthPublicFile(filename) {
    const candidates = [
        path_1.default.resolve(__dirname, '../public', filename),
        path_1.default.resolve(__dirname, '../../../apps/mobile-app/web', filename),
        path_1.default.join(PWA_DIR, filename),
    ];
    return candidates.find((filePath) => fs_1.default.existsSync(filePath)) || null;
}
/** Android APK friends can download from the PWA login / welcome screen. */
function resolveApkDownloadPath() {
    const candidates = [
        path_1.default.resolve(__dirname, '../public/WashQueue-release.apk'),
        path_1.default.resolve(__dirname, '../public/WashQueue.apk'),
        path_1.default.resolve(__dirname, '../../../WashQueue-release.apk'),
        path_1.default.resolve(__dirname, '../../../WashQueue.apk'),
        path_1.default.resolve(__dirname, '../../../apps/mobile-app/build/app/outputs/flutter-apk/app-release.apk'),
    ];
    return candidates.find((filePath) => fs_1.default.existsSync(filePath)) || null;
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
    if (req.path === '/admin' || req.path.startsWith('/admin/'))
        return next();
    return (0, helmet_1.default)({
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
app.use((0, cors_1.default)({
    origin(origin, callback) {
        if (!origin || (0, env_1.isAllowedCorsOrigin)(origin, corsOrigins)) {
            return callback(null, true);
        }
        if (process.env.NODE_ENV !== 'production')
            return callback(null, true);
        console.warn(`[cors] blocked origin: ${origin}`);
        // false (not Error): browser still blocks, but we don't turn it into a 500 JSON body.
        return callback(null, false);
    },
    credentials: true,
}));
/** Large base64 photo uploads use route-level parsers (28mb) — skip the global 100kb limit. */
const LARGE_JSON_UPLOAD_PATHS = new Set([
    '/api/admin/infrastructure/upload-photo',
    '/api/owners/upload-document',
    '/api/auth/upload-profile-photo',
]);
const isLargeJsonUpload = (req) => req.method === 'POST' && LARGE_JSON_UPLOAD_PATHS.has(req.path);
const jsonDefault = express_1.default.json({ limit: '100kb' });
const urlencodedDefault = express_1.default.urlencoded({ extended: true, limit: '100kb' });
app.use((req, res, next) => {
    if (req.path === '/admin' || req.path.startsWith('/admin/'))
        return next();
    if (isLargeJsonUpload(req))
        return next();
    return jsonDefault(req, res, next);
});
app.use((req, res, next) => {
    if (req.path === '/admin' || req.path.startsWith('/admin/'))
        return next();
    if (isLargeJsonUpload(req))
        return next();
    return urlencodedDefault(req, res, next);
});
app.use(requestLog_1.safeRequestLog);
app.use(maintenance_1.maintenanceMiddleware);
// Request rate limit — every /api call (auth has additional login limits in routes/auth.ts)
app.use('/api', rateLimit_1.rateLimitApi);
// Routes
app.use('/api/auth', auth_1.default);
app.use('/api/customers', customers_1.default);
app.use('/api/owners', owners_1.default);
app.use('/api/admin', admin_1.default);
app.use('/api/maps', maps_1.default);
app.use('/api/owner/queue', owner_queue_1.default);
app.use('/api/owner/staff', owner_staff_1.default);
app.use('/api/owner/shop', owner_shop_1.default);
app.use('/api/bookings', bookings_1.default);
app.use('/api/rewards', rewards_1.default);
app.use('/api/profile', profile_1.default);
app.use('/api/notifications', notifications_1.default);
app.use('/api/feedbacks', feedbacks_1.default);
// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'Backend is running',
        authRateLimits: (0, rateLimit_1.isAuthRateLimitDisabled)() ? 'off' : 'on',
    });
});
function sendGoogleAuthPublicFile(res, filename) {
    const file = resolveGoogleAuthPublicFile(filename);
    if (!file) {
        return res.status(404).json({
            error: 'Google sign-in page is not installed on this server',
        });
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (filename.startsWith('google-sign-in') || filename === 'google-auth-bridge.js') {
        res.setHeader('Permissions-Policy', 'identity-credentials-get=(self "https://accounts.google.com")');
    }
    return res.sendFile(file);
}
// PWA Google sign-in (GIS id_token) + local OAuth callback fallback.
app.get('/google-sign-in.html', (_req, res) => sendGoogleAuthPublicFile(res, 'google-sign-in.html'));
app.get('/google-sign-in.js', (_req, res) => sendGoogleAuthPublicFile(res, 'google-sign-in.js'));
app.get('/google-auth-bridge.js', (_req, res) => sendGoogleAuthPublicFile(res, 'google-auth-bridge.js'));
app.get('/google-auth-callback.html', (_req, res) => sendGoogleAuthPublicFile(res, 'google-auth-callback.html'));
app.get('/google-auth-callback.js', (_req, res) => sendGoogleAuthPublicFile(res, 'google-auth-callback.js'));
app.use('/branding', express_1.default.static(path_1.default.resolve(__dirname, '../public/branding'), {
    maxAge: '7d',
    fallthrough: false,
}));
// PWA "Download App" → landing page, then the Android APK.
app.get('/download', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.sendFile(path_1.default.resolve(__dirname, '../public/download.html'));
});
app.get('/download/start.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.type('application/javascript');
    return res.sendFile(path_1.default.resolve(__dirname, '../public/download.js'));
});
app.get([
    '/download/WashQueue.apk',
    '/download/WashQueue-release.apk',
    '/download/app',
    '/WashQueue.apk',
    '/WashQueue-release.apk',
], (_req, res) => {
    const apk = resolveApkDownloadPath();
    if (!apk) {
        return res.status(404).json({
            error: 'Android APK is not available on this server yet',
            hint: 'Build apps/mobile-app release APK and copy it to packages/backend/public/WashQueue-release.apk',
        });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="WashQueue.apk"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.sendFile(apk);
});
// Shareable ngrok URL: /admin -> Next.js admin-web on :3000
function proxyToAdmin(req, res) {
    const headers = { ...req.headers };
    delete headers.connection;
    delete headers['content-length'];
    if (typeof req.headers.host === 'string') {
        headers['x-forwarded-host'] = req.headers.host;
        headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';
    }
    const proxyReq = http_1.default.request({
        hostname: '127.0.0.1',
        port: 3000,
        path: req.originalUrl,
        method: req.method,
        headers,
    }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res);
    });
    proxyReq.on('error', (err) => {
        if (!res.headersSent) {
            res.status(502).json({
                error: 'Admin dashboard is not running on port 3000',
                detail: err.message,
            });
        }
        else {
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
        res.redirect(302, (0, password_reset_1.pwaPasswordResetRedirect)('/forgot-password'));
    });
    app.get('/reset-password', (req, res) => {
        const token = typeof req.query.token === 'string' ? req.query.token : '';
        res.redirect(302, (0, password_reset_1.pwaPasswordResetRedirect)('/reset-password', token || null));
    });
    app.get('/verify-email', (req, res) => {
        const token = typeof req.query.token === 'string' ? req.query.token : '';
        const email = typeof req.query.email === 'string' ? req.query.email : '';
        const params = new URLSearchParams();
        if (token)
            params.set('token', token);
        if (email)
            params.set('email', email);
        const qs = params.toString() ? `?${params.toString()}` : '';
        res.redirect(302, `/#/otp-verification${qs}`);
    });
    app.use(express_1.default.static(PWA_DIR, {
        maxAge: '1h',
        index: 'index.html',
        setHeaders(res, filePath) {
            if (filePath.endsWith('index.html') ||
                filePath.endsWith('flutter_bootstrap.js') ||
                filePath.endsWith('flutter.js') ||
                filePath.endsWith('main.dart.js') ||
                filePath.endsWith('google-auth-callback.html') ||
                filePath.endsWith('google-auth-callback.js') ||
                filePath.endsWith('google-auth-bridge.js') ||
                filePath.endsWith('google-sign-in.html') ||
                filePath.endsWith('google-sign-in.js')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
        },
    }));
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
    }
    else {
        console.log('ℹ️  No APK found for /download/WashQueue.apk yet.');
    }
}
else if (process.env.SERVE_PWA === 'false') {
    console.log('ℹ️  PWA hosting disabled (SERVE_PWA=false).');
}
else {
    console.log(`ℹ️  No PWA build found. Run "npm run build:pwa" once to generate it.`);
}
// Error handling middleware
app.use(auth_2.errorHandler);
// Start server
const server = app.listen(Number(PORT), '0.0.0.0', () => {
    const rl = (0, env_1.getRateLimitConfig)();
    console.log(`🚀 Server is running on http://0.0.0.0:${PORT}`);
    console.log(`📝 API available at http://0.0.0.0:${PORT}/api/auth`);
    const localOrigin = `http://localhost:${PORT}`;
    console.log('🔐 PWA / web Google Sign-In — Web client in Google Cloud Console:');
    console.log(`   Authorized JavaScript origins: ${localOrigin}, https://washqueue.online`);
    console.log(`   Authorized redirect URIs (local fallback): ${localOrigin}/google-auth-callback.html`);
    console.log(`🛡️  Rate limit: ${rl.maxRequests} requests per ${rl.windowMs / 1000}s per IP on /api/*`);
    // Initialize background workers
    queue_worker_1.queueWorker.start();
    // Preload CSV lexicons into memory for fast rule-based analysis
    (0, csv_loader_1.preloadLexicons)();
    // Start mDNS broadcasting for mobile app discovery
    try {
        const bonjour = new bonjour_service_1.Bonjour();
        bonjour.publish({
            name: 'Capstone-API-Server',
            type: 'http',
            protocol: 'tcp',
            port: Number(PORT),
            txt: { path: '/api' }
        });
        console.log(`📡 mDNS service "Capstone-API-Server._http._tcp" is broadcasting on port ${PORT}`);
    }
    catch (err) {
        console.error('❌ Failed to start mDNS broadcasting:', err);
    }
});
// ── Port-conflict guard ───────────────────────────────────────────────────────
// Catches EADDRINUSE so the process exits with a helpful message instead of
// crashing silently and leaving a "zombie" listener on the port.
server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`\n❌  Port ${PORT} is already in use.`);
        console.error(`   Run the following command to free it, then restart:`);
        console.error(`   npx kill-port ${PORT}\n`);
    }
    else {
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
exports.default = app;
//# sourceMappingURL=index.js.map
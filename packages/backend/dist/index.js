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
const fs_1 = __importDefault(require("fs"));
if ((0, rateLimit_1.isAuthRateLimitDisabled)()) {
    (0, rateLimit_1.resetAuthRateLimitStores)();
    console.log('[rate-limit] Auth login/register limits are OFF (capstone testing mode).');
}
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3001;
const corsOrigins = (0, env_1.getCorsOrigins)();
const PWA_DIR = process.env.PWA_DIR
    || path_1.default.resolve(__dirname, '../../../apps/mobile-app/build/web');
const PWA_INDEX = path_1.default.join(PWA_DIR, 'index.html');
const pwaEnabled = process.env.SERVE_PWA !== 'false' && fs_1.default.existsSync(PWA_INDEX);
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
app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: flutterPwaCsp,
}));
// CORS — allowlist only (set CORS_ORIGINS in production)
app.use((0, cors_1.default)({
    origin(origin, callback) {
        if (!origin)
            return callback(null, true);
        if (corsOrigins.includes(origin))
            return callback(null, true);
        if ((0, env_1.isLocalDevOrigin)(origin))
            return callback(null, true);
        if (process.env.NODE_ENV !== 'production')
            return callback(null, true);
        return callback(new Error('Not allowed by CORS'));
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
    if (isLargeJsonUpload(req))
        return next();
    return jsonDefault(req, res, next);
});
app.use((req, res, next) => {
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
// ── Serve the Flutter PWA from the same origin ────────────────────────────
// Same backend serves both the API and the installable web app, so the user
// only needs one command and one URL. CORS preflight is avoided because the
// PWA calls the API on its own origin (configure with API_BASE_URL=/api at
// build time). Auto-detected: if apps/mobile-app/build/web/index.html exists,
// it gets served. Override with PWA_DIR or disable with SERVE_PWA=false.
if (pwaEnabled) {
    app.use(express_1.default.static(PWA_DIR, {
        maxAge: '1h',
        index: 'index.html',
        setHeaders(res, filePath) {
            if (filePath.endsWith('index.html') ||
                filePath.endsWith('flutter_bootstrap.js') ||
                filePath.endsWith('google-auth-callback.html') ||
                filePath.endsWith('google-auth-callback.js')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
        },
    }));
    // SPA fallback: any non-/api path returns index.html so Flutter's router
    // handles deep links like /dashboard, /booking/123, etc.
    app.get(/^\/(?!api\/|health$).*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(PWA_INDEX);
    });
    console.log(`🌐 PWA served from ${PWA_DIR}`);
    console.log(`   Open http://localhost:${PORT} in any browser.`);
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
    if (pwaEnabled) {
        const localOrigin = `http://localhost:${PORT}`;
        console.log('🔐 PWA Google Sign-In — add these in Google Cloud Console (Web client):');
        console.log(`   Authorized JavaScript origins: ${localOrigin}`);
        console.log(`   Authorized redirect URIs: ${localOrigin}/google-auth-callback.html`);
        const ngrokHint = process.env.NGROK_DOMAIN?.trim();
        if (ngrokHint) {
            const ngrokOrigin = ngrokHint.startsWith('http') ? ngrokHint : `https://${ngrokHint}`;
            console.log(`   (+ ngrok) origins: ${ngrokOrigin}`);
            console.log(`   (+ ngrok) redirect: ${ngrokOrigin}/google-auth-callback.html`);
        }
    }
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
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
// Load environment variables FIRST - before any other imports
dotenv_1.default.config();
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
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
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3001;
// CORS must be first to handle preflight
app.use((0, cors_1.default)({
    origin: true,
    credentials: true,
}));
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
// Request logging middleware - moved after body parsing
app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${req.method} ${req.url}`);
    if (req.method === 'POST' && req.body) {
        const bodyStr = JSON.stringify(req.body);
        if (bodyStr && bodyStr.length < 500) {
            console.log('Body:', JSON.stringify(req.body, null, 2));
        }
        else if (bodyStr) {
            console.log('Body: (too large to log)');
        }
    }
    next();
});
// Apply maintenance check globally
app.use(maintenance_1.maintenanceMiddleware);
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
    res.json({ status: 'Backend is running' });
});
// Error handling middleware
app.use(auth_2.errorHandler);
// Start server
const server = app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`🚀 Server is running on http://0.0.0.0:${PORT}`);
    console.log(`📝 API available at http://0.0.0.0:${PORT}/api/auth`);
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
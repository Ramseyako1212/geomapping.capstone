import dotenv from 'dotenv';

// Load environment variables FIRST - before any other imports
dotenv.config();

import express from 'express';
import cors from 'cors';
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

const app = express();
const PORT = process.env.PORT || 3001;

// CORS must be first to handle preflight
app.use(cors({
  origin: true,
  credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging middleware - moved after body parsing
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.url}`);
  if (req.method === 'POST' && req.body) {
    const bodyStr = JSON.stringify(req.body);
    if (bodyStr && bodyStr.length < 500) {
      console.log('Body:', JSON.stringify(req.body, null, 2));
    } else if (bodyStr) {
      console.log('Body: (too large to log)');
    }
  }
  next();
});

// Apply maintenance check globally
app.use(maintenanceMiddleware);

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
  res.json({ status: 'Backend is running' });
});

// Error handling middleware
app.use(errorHandler);

// Start server
const server = app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`🚀 Server is running on http://0.0.0.0:${PORT}`);
  console.log(`📝 API available at http://0.0.0.0:${PORT}/api/auth`);
  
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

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




const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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




// Request logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  if (req.method === 'POST') {
    console.log('Body:', JSON.stringify(req.body, null, 2));
  }
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'Backend is running' });
});

// Error handling middleware
app.use(errorHandler);

// Start server
app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`🚀 Server is running on http://0.0.0.0:${PORT}`);
  console.log(`📝 API available at http://0.0.0.0:${PORT}/api/auth`);
  
  // Initialize background workers
  queueWorker.start();
});

export default app;

// WASHQUEUE Root Service Entrypoint for Vercel Express Framework Preset
const express = require('express');
const app = express();

app.use(express.json());

// Health check
app.get(['/health', '/healthz'], (req, res) => {
  res.json({
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Redirect or forward API calls to the production Render backend
app.use('/api', (req, res) => {
  res.redirect(307, `https://geomapping-capstone.onrender.com${req.originalUrl}`);
});

// Root info
app.get('*', (req, res) => {
  res.json({
    service: 'WASHQUEUE API Gateway',
    status: 'online',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    endpoints: {
      pwa: 'https://web-ten-fawn-58.vercel.app',
      render_backend: 'https://geomapping-capstone.onrender.com',
      health: '/health'
    }
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    console.log(`WASHQUEUE service listening on port ${PORT}`);
  });
}

module.exports = app;

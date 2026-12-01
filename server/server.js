require('dotenv').config();
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Server: SocketIOServer } = require('socket.io');

const config = require('./config/config');
const { initSchema, closeDatabase } = require('./db/database');

const claimRoutes = require('./routes/claimRoutes');
const batchRoutes = require('./routes/batchRoutes');
const rewardsRoutes = require('./routes/rewardsRoutes');
const customerRoutes = require('./routes/customerRoutes');
const fraudRoutes = require('./routes/fraudRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH']
  }
});

// Store io in express app for route handlers
app.set('io', io);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend assets
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api/claim', claimRoutes);
app.use('/api/batches', batchRoutes);
app.use('/api/rewards', rewardsRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/fraud', fraudRoutes);
app.use('/api/analytics', analyticsRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    system: 'Customer Loyalty Rewards System',
    timestamp: new Date().toISOString()
  });
});

// Real-time WebSocket connection handling
io.on('connection', (socket) => {
  // console.log(`[Socket.IO] Client connected: ${socket.id}`);
  socket.on('disconnect', () => {
    // console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  const status = err.statusCode || 500;
  res.status(status).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
});

let isListening = false;

async function startServer(port = config.port) {
  await initSchema();

  return new Promise((resolve) => {
    const s = server.listen(port, config.host, () => {
      isListening = true;
      console.log(`================================================================`);
      console.log(`🏭 Factory Customer Loyalty System running at: http://${config.host}:${port}`);
      console.log(`📱 Customer Loyalty Portal:       http://localhost:${port}/customer.html`);
      console.log(`📊 Factory Owner Command Center:  http://localhost:${port}/owner.html`);
      console.log(`================================================================`);
      resolve(s);
    });
  });
}

async function stopServer() {
  return new Promise((resolve) => {
    if (isListening) {
      server.close(() => {
        isListening = false;
        closeDatabase().then(resolve);
      });
    } else {
      closeDatabase().then(resolve);
    }
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = {
  app,
  server,
  io,
  startServer,
  stopServer
};

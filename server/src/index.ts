import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { initDatabase } from './db/database.js';
import { userRoutes } from './routes/userRoutes.js';
import { conversationRoutes } from './routes/conversationRoutes.js';
import { setupSocketHandler } from './gateway/SocketHandler.js';
import { setupHeartbeat } from './gateway/Heartbeat.js';
import { initRedis } from './redis/redisClient.js';

const PORT = parseInt(process.env.PORT || '4000', 10);

async function bootstrap() {
  // 1. Initialize Redis connection pool (if configured)
  initRedis();

  // 2. Initialize SQLite storage and schema
  initDatabase();
  console.log('[Bootstrap] Database schema initialized and seed users ready.');

  // 2. Setup Express REST layer
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // API Routes
  app.use('/api/users', userRoutes);
  app.use('/api/conversations', conversationRoutes);

  // 3. Create HTTP server
  const server = http.createServer(app);

  // 4. Attach WebSocket Gateway
  const wss = new WebSocketServer({
    server,
    path: '/ws',
  });

  setupSocketHandler(wss);
  const stopHeartbeat = setupHeartbeat(wss, 30000);

  // 5. Start listening
  server.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🚀 Real-Time Chat Server running on http://localhost:${PORT}`);
    console.log(`🔌 WebSocket Gateway ready at ws://localhost:${PORT}/ws`);
    console.log(`=======================================================`);
  });

  // Graceful shutdown handling
  const shutdown = () => {
    console.log('\n[Shutdown] Terminating chat server gracefully...');
    stopHeartbeat();
    wss.close(() => {
      server.close(() => {
        console.log('[Shutdown] All connections closed. Exiting.');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});

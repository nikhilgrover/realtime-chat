import { WebSocketServer } from 'ws';
import { AuthenticatedSocket } from './ConnectionManager.js';

/**
 * System Design Insight: Application-Level Heartbeat (Ping/Pong)
 * TCP keep-alive packets are handled at the OS level and often fail to detect application deadlocks,
 * proxies dropping silent connections, or mobile clients losing signal in elevators.
 * We use an active heartbeat interval to detect and purge dead sockets proactively.
 */
export function setupHeartbeat(wss: WebSocketServer, intervalMs = 30000): () => void {
  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      const socket = ws as AuthenticatedSocket;
      if (socket.isAlive === false) {
        // Socket did not respond to previous ping -> dead connection
        console.log(`[Heartbeat] Terminating inactive socket for user: ${socket.userId || 'unauthenticated'}`);
        return socket.terminate();
      }

      // Mark as unverified and ping
      socket.isAlive = false;
      socket.ping();
    });
  }, intervalMs);

  return () => clearInterval(interval);
}

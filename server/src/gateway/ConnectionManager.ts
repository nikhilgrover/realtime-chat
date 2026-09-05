import { WebSocket } from 'ws';
import { ServerMessage } from '../types/protocol.js';

export interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

/**
 * ConnectionManager
 * System Design Insight:
 * A single user can have multiple active connections (e.g., iPhone app + Chrome tab on MacBook).
 * If we map userId -> WebSocket, the user's second device will overwrite and break the first device.
 * Therefore, we map userId -> Set<WebSocket>.
 */
export class ConnectionManager {
  private userSockets: Map<string, Set<WebSocket>> = new Map();
  private socketUsers: WeakMap<WebSocket, string> = new WeakMap();

  public addConnection(userId: string, socket: WebSocket): void {
    if (!this.userSockets.has(userId)) {
      this.userSockets.set(userId, new Set());
    }
    this.userSockets.get(userId)!.add(socket);
    this.socketUsers.set(socket, userId);
  }

  public removeConnection(socket: WebSocket): string | null {
    const userId = this.socketUsers.get(socket);
    if (!userId) return null;

    const sockets = this.userSockets.get(userId);
    if (sockets) {
      sockets.delete(socket);
      if (sockets.size === 0) {
        this.userSockets.delete(userId);
      }
    }
    this.socketUsers.delete(socket);
    return userId;
  }

  public getUserId(socket: WebSocket): string | null {
    return this.socketUsers.get(socket) || null;
  }

  public isUserOnline(userId: string): boolean {
    const sockets = this.userSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  public getOnlineUserIds(): string[] {
    return Array.from(this.userSockets.keys());
  }

  /**
   * Send a message to all active devices of a specific user.
   */
  public sendToUser(userId: string, message: ServerMessage): void {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;

    const serialized = JSON.stringify(message);
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(serialized);
      }
    }
  }

  /**
   * Broadcast a message to all active users on this Gateway.
   */
  public broadcastAll(message: ServerMessage): void {
    const serialized = JSON.stringify(message);
    for (const [, sockets] of this.userSockets) {
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(serialized);
        }
      }
    }
  }
}

export const connectionManager = new ConnectionManager();

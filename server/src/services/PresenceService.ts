import { connectionManager } from '../gateway/ConnectionManager.js';
import { conversationRepository } from '../repositories/conversationRepository.js';
import { eventBus } from '../pubsub/RedisBus.js';
import { getRedisClient, isRedisAvailable } from '../redis/redisClient.js';

// Unique identifier for this specific server node instance in the cluster
const SERVER_INSTANCE_ID = `server-${process.pid}-${Math.random().toString(36).substring(2, 7)}`;

export class PresenceService {
  /**
   * System Design Insight: Senior/Staff Distributed Heartbeat Lease
   * 1. Multi-device & multi-node awareness:
   *    We track a set of active connections: presence:sockets:{userId} (stores socket/server IDs).
   * 2. Automatic Zombie Purge via TTL:
   *    A user's presence key: presence:status:{userId} has a 60-second TTL.
   *    Heartbeat pongs extend the lease (EXPIRE).
   *    If an entire server rack crashes, Redis automatically expires the user's presence without manual cleanup.
   */
  public async handleUserConnected(userId: string): Promise<void> {
    const redis = getRedisClient();
    if (redis && isRedisAvailable()) {
      await redis.sadd(`presence:sockets:${userId}`, SERVER_INSTANCE_ID);
      await redis.set(`presence:status:${userId}`, 'ONLINE', 'EX', 60);
    }

    await this.broadcastPresence(userId, 'ONLINE');
  }

  public async refreshHeartbeat(userId: string): Promise<void> {
    const redis = getRedisClient();
    if (redis && isRedisAvailable()) {
      await redis.expire(`presence:status:${userId}`, 60);
    }
  }

  public async handleUserDisconnected(userId: string): Promise<void> {
    const redis = getRedisClient();
    let isStillOnline = false;

    if (redis && isRedisAvailable()) {
      await redis.srem(`presence:sockets:${userId}`, SERVER_INSTANCE_ID);
      const remainingSockets = await redis.scard(`presence:sockets:${userId}`);
      if (remainingSockets === 0) {
        await redis.del(`presence:status:${userId}`);
        isStillOnline = false;
      } else {
        isStillOnline = true;
      }
    } else {
      isStillOnline = connectionManager.isUserOnline(userId);
    }

    if (!isStillOnline) {
      await this.broadcastPresence(userId, 'OFFLINE');
    }
  }

  public async isUserOnline(userId: string): Promise<boolean> {
    const redis = getRedisClient();
    if (redis && isRedisAvailable()) {
      const exists = await redis.exists(`presence:status:${userId}`);
      return exists === 1;
    }
    return connectionManager.isUserOnline(userId);
  }

  private async broadcastPresence(userId: string, status: 'ONLINE' | 'OFFLINE'): Promise<void> {
    const conversations = await conversationRepository.getUserConversations(userId);
    const partnerIds = new Set<string>();

    for (const conv of conversations) {
      if (conv.members) {
        for (const member of conv.members) {
          if (member.userId !== userId) {
            partnerIds.add(member.userId);
          }
        }
      }
    }

    const payload = {
      userId,
      status,
      lastSeen: new Date().toISOString(),
      targetUserIds: Array.from(partnerIds),
    };

    // Publish to RedisBus so other server nodes notify their connected clients
    await eventBus.publish('presence:update', payload);

    // Deliver to local sockets on this instance
    for (const partnerId of partnerIds) {
      connectionManager.sendToUser(partnerId, {
        type: 'PRESENCE_UPDATE',
        payload: {
          userId,
          status,
          lastSeen: payload.lastSeen,
        },
      });
    }
  }
}

export const presenceService = new PresenceService();

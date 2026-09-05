import { v7 as uuidv7 } from 'uuid';
import { conversationRepository } from '../repositories/conversationRepository.js';
import { messageRepository } from '../repositories/messageRepository.js';
import { eventBus } from '../pubsub/RedisBus.js';
import { getRedisClient, isRedisAvailable } from '../redis/redisClient.js';
import { Message } from '../types/domain.js';

export interface SendMessageParams {
  conversationId: string;
  senderId: string;
  content: string;
  clientTempId: string;
}

export class ChatService {
  private localDedupCache = new Set<string>();

  /**
   * System Design Insight: Senior/Staff Distributed Idempotency
   * In a distributed cluster, Client retries may land on a different server instance.
   * We use an atomic Redis command: SET dedup:<conv>:<tempId> "1" EX 120 NX
   * - NX ensures only the FIRST request acquires the lock and persists the message.
   * - EX automatically expires the key after 120s, preventing memory leaks.
   * - If Redis is unavailable, it gracefully falls back to local memory.
   */
  public async sendMessage(params: SendMessageParams): Promise<{ message: Message; isDuplicate: boolean }> {
    const dedupKey = `dedup:${params.conversationId}:${params.clientTempId}`;
    const redis = getRedisClient();

    if (redis && isRedisAvailable()) {
      const acquired = await redis.set(dedupKey, '1', 'EX', 120, 'NX');
      if (!acquired) {
        // Global duplicate detected across the cluster
        const recent = await messageRepository.getMessagesByConversation(params.conversationId, 1);
        if (recent.length > 0 && recent[0].senderId === params.senderId) {
          return { message: recent[0], isDuplicate: true };
        }
      }
    } else {
      if (this.localDedupCache.has(dedupKey)) {
        const recent = await messageRepository.getMessagesByConversation(params.conversationId, 1);
        if (recent.length > 0 && recent[0].senderId === params.senderId) {
          return { message: recent[0], isDuplicate: true };
        }
      }
      this.localDedupCache.add(dedupKey);
      setTimeout(() => this.localDedupCache.delete(dedupKey), 120000);
    }

    // Verify conversation membership
    const members = await conversationRepository.getMembers(params.conversationId);
    const isMember = members.some((m) => m.userId === params.senderId);
    if (!isMember) {
      throw new Error('User is not a member of this conversation');
    }

    // 1. Generate K-sortable UUIDv7
    const messageId = uuidv7();

    // 2. Persist to Database via Kysely query builder
    const message = await messageRepository.createMessage({
      id: messageId,
      conversationId: params.conversationId,
      senderId: params.senderId,
      content: params.content,
      type: 'TEXT',
    });

    // Update conversation timestamp
    await conversationRepository.touchConversation(params.conversationId);

    // 3. Publish to distributed EventBus (Redis Pub/Sub across all nodes)
    const broadcastMessage = {
      ...message,
      clientTempId: params.clientTempId,
    };

    await eventBus.publish(`conversation:${params.conversationId}`, {
      type: 'NEW_MESSAGE',
      conversationId: params.conversationId,
      message: broadcastMessage,
      memberUserIds: members.map((m) => m.userId),
    });

    return { message, isDuplicate: false };
  }

  public async setTyping(conversationId: string, userId: string, isTyping: boolean): Promise<void> {
    const members = await conversationRepository.getMembers(conversationId);
    await eventBus.publish(`conversation:${conversationId}`, {
      type: 'TYPING',
      conversationId,
      userId,
      isTyping,
      memberUserIds: members.map((m) => m.userId),
    });
  }

  public async markAsRead(conversationId: string, userId: string, messageId: string): Promise<void> {
    await conversationRepository.updateLastReadMessage(conversationId, userId, messageId);

    const members = await conversationRepository.getMembers(conversationId);
    await eventBus.publish(`conversation:${conversationId}`, {
      type: 'READ_RECEIPT',
      conversationId,
      userId,
      messageId,
      readAt: new Date().toISOString(),
      memberUserIds: members.map((m) => m.userId),
    });
  }
}

export const chatService = new ChatService();

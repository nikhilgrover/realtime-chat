import { EventBus, EventHandler } from './EventBus.js';
import { InMemoryBus } from './InMemoryBus.js';
import { getRedisClient, getRedisSubClient } from '../redis/redisClient.js';

/**
 * System Design Insight: Distributed EventBus (Redis Pub/Sub)
 * In a multi-node cluster behind an Application Load Balancer (ALB),
 * clients are distributed across disparate server instances.
 * When Server A emits an event, Redis Pub/Sub broadcasts it across all cluster nodes.
 * If Redis is not available, it seamlessly falls back to InMemoryBus for local development.
 */
export class RedisBus implements EventBus {
  private inMemoryFallback = new InMemoryBus();
  private patternListeners = new Map<string, Set<EventHandler>>();
  private channelListeners = new Map<string, Set<EventHandler>>();
  private isSubscribedGlobally = false;

  private setupListenersIfNeeded(): void {
    const sub = getRedisSubClient();
    if (!sub || this.isSubscribedGlobally) return;

    this.isSubscribedGlobally = true;

    // Pattern messages (e.g. conversation:*)
    sub.on('pmessage', (pattern, channel, message) => {
      try {
        const parsed = JSON.parse(message);
        const handlers = this.patternListeners.get(pattern);
        if (handlers) {
          handlers.forEach((handler) => handler(parsed));
        }
      } catch (err) {
        console.error('[RedisBus] Failed to parse pmessage JSON:', err);
      }
    });

    // Exact channel messages
    sub.on('message', (channel, message) => {
      try {
        const parsed = JSON.parse(message);
        const handlers = this.channelListeners.get(channel);
        if (handlers) {
          handlers.forEach((handler) => handler(parsed));
        }
      } catch (err) {
        console.error('[RedisBus] Failed to parse channel message JSON:', err);
      }
    });
  }

  async publish<T = any>(topic: string, data: T): Promise<void> {
    const pub = getRedisClient();
    if (!pub) {
      return this.inMemoryFallback.publish(topic, data);
    }

    try {
      const serialized = JSON.stringify(data);
      await pub.publish(topic, serialized);
    } catch (err) {
      console.warn('[RedisBus] Failed to publish via Redis, falling back to local memory:', err);
      await this.inMemoryFallback.publish(topic, data);
    }
  }

  async subscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void> {
    const sub = getRedisSubClient();
    if (!sub) {
      return this.inMemoryFallback.subscribe(topic, handler);
    }

    this.setupListenersIfNeeded();

    const isPattern = topic.includes('*');
    const targetMap = isPattern ? this.patternListeners : this.channelListeners;

    if (!targetMap.has(topic)) {
      targetMap.set(topic, new Set());
      try {
        if (isPattern) {
          await sub.psubscribe(topic);
        } else {
          await sub.subscribe(topic);
        }
      } catch (err) {
        console.error(`[RedisBus] Failed to subscribe to topic ${topic}:`, err);
      }
    }

    targetMap.get(topic)!.add(handler);
  }

  async unsubscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void> {
    const sub = getRedisSubClient();
    if (!sub) {
      return this.inMemoryFallback.unsubscribe(topic, handler);
    }

    const isPattern = topic.includes('*');
    const targetMap = isPattern ? this.patternListeners : this.channelListeners;

    const handlers = targetMap.get(topic);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        targetMap.delete(topic);
        try {
          if (isPattern) {
            await sub.punsubscribe(topic);
          } else {
            await sub.unsubscribe(topic);
          }
        } catch (err) {
          console.error(`[RedisBus] Failed to unsubscribe from topic ${topic}:`, err);
        }
      }
    }
  }
}

export const eventBus = new RedisBus();

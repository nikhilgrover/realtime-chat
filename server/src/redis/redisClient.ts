import { Redis } from 'ioredis';

const REDIS_URL = process.env.REDIS_URL;

let commandClient: Redis | null = null;
let subscriberClient: Redis | null = null;
let isRedisConnected = false;

/**
 * System Design Insight: Senior/Staff Connection Architecture
 * In Redis, when a connection issues SUBSCRIBE or PSUBSCRIBE, it enters "subscriber mode"
 * and is strictly forbidden from executing regular data commands (GET, SET, EXPIRE, etc.).
 * A production architecture must maintain two distinct connection pools:
 * 1. Command Client: For caching, TTL presence, and atomic SETNX idempotency.
 * 2. Subscriber Client: Dedicated exclusively to listening for pub/sub channel events.
 */
export function initRedis(): { commandClient: Redis | null; subscriberClient: Redis | null } {
  if (!REDIS_URL) {
    console.log('[Redis] REDIS_URL not configured. Operating in single-node in-memory fallback mode.');
    return { commandClient: null, subscriberClient: null };
  }

  const redisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times: number) {
      // Exponential backoff with jitter (max 5s)
      const delay = Math.min(times * 200, 5000) + Math.floor(Math.random() * 200);
      console.warn(`[Redis] Connection lost. Reconnecting in ${delay}ms (attempt #${times})...`);
      return delay;
    },
  };

  try {
    commandClient = new Redis(REDIS_URL, redisOptions);
    subscriberClient = new Redis(REDIS_URL, redisOptions);

    commandClient.on('connect', () => {
      console.log('✅ [Redis] Command client connected.');
      isRedisConnected = true;
    });

    subscriberClient.on('connect', () => {
      console.log('✅ [Redis] Subscriber client connected.');
    });

    commandClient.on('error', (err) => {
      console.error('❌ [Redis Error - Command Client]:', err.message);
    });

    subscriberClient.on('error', (err) => {
      console.error('❌ [Redis Error - Subscriber Client]:', err.message);
    });

    commandClient.on('close', () => {
      isRedisConnected = false;
    });

    return { commandClient, subscriberClient };
  } catch (err) {
    console.error('[Redis] Initialization failure:', err);
    return { commandClient: null, subscriberClient: null };
  }
}

export function getRedisClient(): Redis | null {
  return commandClient;
}

export function getRedisSubClient(): Redis | null {
  return subscriberClient;
}

export function isRedisAvailable(): boolean {
  return isRedisConnected && commandClient !== null && commandClient.status === 'ready';
}

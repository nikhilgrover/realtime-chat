export type EventHandler<T = any> = (data: T) => void;

/**
 * EventBus Abstraction
 * System Design Insight:
 * Decoupling the WebSocket server from the message transport allows us to run on a single machine
 * during local development, and seamlessly switch to Redis Pub/Sub, Kafka, or NATS in production
 * with ZERO changes to the application business logic.
 */
export interface EventBus {
  publish<T = any>(topic: string, data: T): Promise<void>;
  subscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void>;
  unsubscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void>;
}

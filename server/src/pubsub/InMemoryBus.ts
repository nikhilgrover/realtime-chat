import { EventEmitter } from 'node:events';
import { EventBus, EventHandler } from './EventBus.js';

export class InMemoryBus implements EventBus {
  private emitter: EventEmitter;
  private patternListeners: Map<string, Set<EventHandler>> = new Map();

  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(10000);
  }

  async publish<T = any>(topic: string, data: T): Promise<void> {
    setImmediate(() => {
      // 1. Direct exact topic listeners
      this.emitter.emit(topic, data);

      // 2. Pattern listeners (e.g., prefix matching for 'conversation:*')
      for (const [pattern, handlers] of this.patternListeners) {
        if (pattern.endsWith('*')) {
          const prefix = pattern.slice(0, -1);
          if (topic.startsWith(prefix)) {
            handlers.forEach((h) => h(data));
          }
        }
      }
    });
  }

  async subscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void> {
    if (topic.includes('*')) {
      if (!this.patternListeners.has(topic)) {
        this.patternListeners.set(topic, new Set());
      }
      this.patternListeners.get(topic)!.add(handler);
    } else {
      this.emitter.on(topic, handler);
    }
  }

  async unsubscribe<T = any>(topic: string, handler: EventHandler<T>): Promise<void> {
    if (topic.includes('*')) {
      const handlers = this.patternListeners.get(topic);
      if (handlers) {
        handlers.delete(handler);
        if (handlers.size === 0) {
          this.patternListeners.delete(topic);
        }
      }
    } else {
      this.emitter.off(topic, handler);
    }
  }
}

export const inMemoryBus = new InMemoryBus();

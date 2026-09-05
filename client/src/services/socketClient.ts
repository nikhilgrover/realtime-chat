import type { ConnectionState, Message, PresenceStatus } from '../types';

type MessageHandler = (message: Message) => void;
type AckHandler = (ack: { clientTempId: string; messageId: string; conversationId: string; createdAt: string }) => void;
type TypingHandler = (typing: { conversationId: string; userId: string; isTyping: boolean }) => void;
type ReadReceiptHandler = (receipt: { conversationId: string; userId: string; messageId: string; readAt: string }) => void;
type PresenceHandler = (presence: { userId: string; status: PresenceStatus; lastSeen: string }) => void;
type StatusHandler = (status: ConnectionState) => void;

/**
 * System Design Insight: Resilient WebSocket Client
 * 1. Connection State Machine: DISCONNECTED -> CONNECTING -> CONNECTED -> RECONNECTING
 * 2. Exponential Backoff with Jitter: Prevents the "Thundering Herd" problem on server reboot.
 * 3. Offline Outbox Queue: Messages queued during transient disconnects are flushed upon reconnection.
 */
export class SocketClient {
  private ws: WebSocket | null = null;
  private currentUserId: string | null = null;
  private connectionState: ConnectionState = 'DISCONNECTED';
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private shouldReconnect = true;
  private offlineQueue: string[] = [];

  // Callbacks
  private onMessageCallbacks = new Set<MessageHandler>();
  private onAckCallbacks = new Set<AckHandler>();
  private onTypingCallbacks = new Set<TypingHandler>();
  private onReadReceiptCallbacks = new Set<ReadReceiptHandler>();
  private onPresenceCallbacks = new Set<PresenceHandler>();
  private onStatusCallbacks = new Set<StatusHandler>();

  public connect(userId: string): void {
    this.currentUserId = userId;
    this.shouldReconnect = true;
    this.reconnectAttempts = 0;
    this.establishConnection();
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setConnectionState('DISCONNECTED');
  }

  public getStatus(): ConnectionState {
    return this.connectionState;
  }

  private setConnectionState(state: ConnectionState): void {
    this.connectionState = state;
    this.onStatusCallbacks.forEach((cb) => cb(state));
  }

  private establishConnection(): void {
    if (!this.currentUserId || this.ws) return;

    this.setConnectionState(this.reconnectAttempts === 0 ? 'CONNECTING' : 'RECONNECTING');

    // Dynamically calculate WS protocol and host (works with Vite proxy or direct)
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[WS] Connection established');
        this.reconnectAttempts = 0;
        this.setConnectionState('CONNECTED');

        // Authenticate session immediately
        this.sendRaw({
          type: 'AUTH',
          payload: { userId: this.currentUserId },
        });

        // Flush queued messages
        while (this.offlineQueue.length > 0) {
          const item = this.offlineQueue.shift();
          if (item) this.ws?.send(item);
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleIncomingMessage(data);
        } catch (e) {
          console.error('[WS] Failed to parse frame:', e);
        }
      };

      this.ws.onclose = () => {
        this.ws = null;
        if (this.shouldReconnect) {
          this.scheduleReconnect();
        } else {
          this.setConnectionState('DISCONNECTED');
        }
      };

      this.ws.onerror = (err) => {
        console.warn('[WS] Socket error encountered:', err);
      };
    } catch (err) {
      console.error('[WS] Connection failed to start:', err);
      this.scheduleReconnect();
    }
  }

  /**
   * System Design Insight: Exponential Backoff with Jitter
   * Formula: delay = min(maxDelay, baseDelay * 2^attempts) + randomJitter
   */
  private scheduleReconnect(): void {
    this.setConnectionState('RECONNECTING');
    const baseDelay = 1000;
    const maxDelay = 15000;
    const jitter = Math.floor(Math.random() * 1000);
    const delay = Math.min(maxDelay, baseDelay * Math.pow(2, this.reconnectAttempts)) + jitter;

    console.log(`[WS] Reconnecting in ${delay}ms (attempt #${this.reconnectAttempts + 1})`);
    this.reconnectAttempts++;

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.establishConnection();
    }, delay);
  }

  private handleIncomingMessage(msg: any): void {
    switch (msg.type) {
      case 'AUTH_SUCCESS':
        console.log('[WS] Authenticated successfully');
        break;

      case 'CHAT_ACK':
        this.onAckCallbacks.forEach((cb) => cb(msg.payload));
        break;

      case 'CHAT_MESSAGE':
        this.onMessageCallbacks.forEach((cb) => cb(msg.payload.message));
        break;

      case 'CHAT_TYPING':
        this.onTypingCallbacks.forEach((cb) => cb(msg.payload));
        break;

      case 'CHAT_READ_RECEIPT':
        this.onReadReceiptCallbacks.forEach((cb) => cb(msg.payload));
        break;

      case 'PRESENCE_UPDATE':
        this.onPresenceCallbacks.forEach((cb) => cb(msg.payload));
        break;

      case 'HEARTBEAT_PING':
        // Reply with pong
        this.sendRaw({ type: 'HEARTBEAT_PONG' });
        break;

      case 'ERROR':
        console.error('[WS Server Error]', msg.payload);
        break;
    }
  }

  private sendRaw(data: any): void {
    const serialized = JSON.stringify(data);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
    } else {
      this.offlineQueue.push(serialized);
    }
  }

  public sendMessage(conversationId: string, clientTempId: string, content: string): void {
    this.sendRaw({
      type: 'CHAT_SEND',
      payload: { conversationId, clientTempId, content },
    });
  }

  public sendTyping(conversationId: string, isTyping: boolean): void {
    this.sendRaw({
      type: 'CHAT_TYPING',
      payload: { conversationId, isTyping },
    });
  }

  public sendRead(conversationId: string, messageId: string): void {
    this.sendRaw({
      type: 'CHAT_READ',
      payload: { conversationId, messageId },
    });
  }

  // Event subscription helpers
  public onMessage(cb: MessageHandler): () => void {
    this.onMessageCallbacks.add(cb);
    return () => this.onMessageCallbacks.delete(cb);
  }

  public onAck(cb: AckHandler): () => void {
    this.onAckCallbacks.add(cb);
    return () => this.onAckCallbacks.delete(cb);
  }

  public onTyping(cb: TypingHandler): () => void {
    this.onTypingCallbacks.add(cb);
    return () => this.onTypingCallbacks.delete(cb);
  }

  public onReadReceipt(cb: ReadReceiptHandler): () => void {
    this.onReadReceiptCallbacks.add(cb);
    return () => this.onReadReceiptCallbacks.delete(cb);
  }

  public onPresence(cb: PresenceHandler): () => void {
    this.onPresenceCallbacks.add(cb);
    return () => this.onPresenceCallbacks.delete(cb);
  }

  public onStatusChange(cb: StatusHandler): () => void {
    this.onStatusCallbacks.add(cb);
    return () => this.onStatusCallbacks.delete(cb);
  }
}

export const socketClient = new SocketClient();

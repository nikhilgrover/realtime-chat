import { Message, PresenceStatus } from './domain.js';

/**
 * Protocol Envelope pattern:
 * Every packet over the WebSocket wire contains a predictable shape:
 * - type: Identifies the operation
 * - traceId: Optional correlation ID for tracing requests across client & server logs
 * - payload: The typed data
 */

// ============================
// Client -> Server Messages
// ============================

export type ClientMessageType =
  | 'AUTH'
  | 'CHAT_SEND'
  | 'CHAT_TYPING'
  | 'CHAT_READ'
  | 'HEARTBEAT_PONG';

export interface AuthClientMessage {
  type: 'AUTH';
  traceId?: string;
  payload: {
    userId: string;
  };
}

export interface ChatSendClientMessage {
  type: 'CHAT_SEND';
  traceId?: string;
  payload: {
    conversationId: string;
    clientTempId: string; // Idempotency key & optimistic UI mapping
    content: string;
  };
}

export interface ChatTypingClientMessage {
  type: 'CHAT_TYPING';
  traceId?: string;
  payload: {
    conversationId: string;
    isTyping: boolean;
  };
}

export interface ChatReadClientMessage {
  type: 'CHAT_READ';
  traceId?: string;
  payload: {
    conversationId: string;
    messageId: string;
  };
}

export interface HeartbeatPongClientMessage {
  type: 'HEARTBEAT_PONG';
  traceId?: string;
  payload?: Record<string, never>;
}

export type ClientMessage =
  | AuthClientMessage
  | ChatSendClientMessage
  | ChatTypingClientMessage
  | ChatReadClientMessage
  | HeartbeatPongClientMessage;

// ============================
// Server -> Client Messages
// ============================

export type ServerMessageType =
  | 'AUTH_SUCCESS'
  | 'CHAT_ACK'
  | 'CHAT_MESSAGE'
  | 'CHAT_TYPING'
  | 'CHAT_READ_RECEIPT'
  | 'PRESENCE_UPDATE'
  | 'HEARTBEAT_PING'
  | 'ERROR';

export interface AuthSuccessServerMessage {
  type: 'AUTH_SUCCESS';
  traceId?: string;
  payload: {
    userId: string;
    serverTime: string;
  };
}

export interface ChatAckServerMessage {
  type: 'CHAT_ACK';
  traceId?: string;
  payload: {
    clientTempId: string;
    messageId: string;
    conversationId: string;
    createdAt: string;
    status: 'SENT';
  };
}

export interface ChatMessageServerMessage {
  type: 'CHAT_MESSAGE';
  traceId?: string;
  payload: {
    message: Message;
  };
}

export interface ChatTypingServerMessage {
  type: 'CHAT_TYPING';
  traceId?: string;
  payload: {
    conversationId: string;
    userId: string;
    isTyping: boolean;
  };
}

export interface ChatReadReceiptServerMessage {
  type: 'CHAT_READ_RECEIPT';
  traceId?: string;
  payload: {
    conversationId: string;
    userId: string;
    messageId: string;
    readAt: string;
  };
}

export interface PresenceUpdateServerMessage {
  type: 'PRESENCE_UPDATE';
  traceId?: string;
  payload: {
    userId: string;
    status: PresenceStatus;
    lastSeen: string;
  };
}

export interface HeartbeatPingServerMessage {
  type: 'HEARTBEAT_PING';
  traceId?: string;
  payload: {
    timestamp: number;
  };
}

export interface ErrorServerMessage {
  type: 'ERROR';
  traceId?: string;
  payload: {
    code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'BAD_REQUEST' | 'RATE_LIMITED' | 'SERVER_ERROR';
    message: string;
  };
}

export type ServerMessage =
  | AuthSuccessServerMessage
  | ChatAckServerMessage
  | ChatMessageServerMessage
  | ChatTypingServerMessage
  | ChatReadReceiptServerMessage
  | PresenceUpdateServerMessage
  | HeartbeatPingServerMessage
  | ErrorServerMessage;

import { WebSocket, WebSocketServer } from 'ws';
import { AuthenticatedSocket, connectionManager } from './ConnectionManager.js';
import { ClientMessage, ServerMessage } from '../types/protocol.js';
import { chatService } from '../services/ChatService.js';
import { presenceService } from '../services/PresenceService.js';
import { eventBus } from '../pubsub/RedisBus.js';
import { userRepository } from '../repositories/userRepository.js';

export function setupSocketHandler(wss: WebSocketServer): void {
  // Subscribe this server node to distributed conversation events (Redis Pub/Sub)
  eventBus.subscribe('conversation:*', (data: any) => {
    if (!data || !Array.isArray(data.memberUserIds)) return;

    if (data.type === 'NEW_MESSAGE') {
      const serverMsg: ServerMessage = {
        type: 'CHAT_MESSAGE',
        payload: { message: data.message },
      };
      for (const uid of data.memberUserIds) {
        connectionManager.sendToUser(uid, serverMsg);
      }
    } else if (data.type === 'TYPING') {
      const serverMsg: ServerMessage = {
        type: 'CHAT_TYPING',
        payload: {
          conversationId: data.conversationId,
          userId: data.userId,
          isTyping: data.isTyping,
        },
      };
      for (const uid of data.memberUserIds) {
        if (uid !== data.userId) {
          connectionManager.sendToUser(uid, serverMsg);
        }
      }
    } else if (data.type === 'READ_RECEIPT') {
      const serverMsg: ServerMessage = {
        type: 'CHAT_READ_RECEIPT',
        payload: {
          conversationId: data.conversationId,
          userId: data.userId,
          messageId: data.messageId,
          readAt: data.readAt,
        },
      };
      for (const uid of data.memberUserIds) {
        if (uid !== data.userId) {
          connectionManager.sendToUser(uid, serverMsg);
        }
      }
    }
  });

  // Subscribe to distributed presence updates from other nodes
  eventBus.subscribe('presence:update', (payload: any) => {
    if (!payload || !Array.isArray(payload.targetUserIds)) return;

    const serverMsg: ServerMessage = {
      type: 'PRESENCE_UPDATE',
      payload: {
        userId: payload.userId,
        status: payload.status,
        lastSeen: payload.lastSeen,
      },
    };

    for (const targetId of payload.targetUserIds) {
      connectionManager.sendToUser(targetId, serverMsg);
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    const socket = ws as AuthenticatedSocket;
    socket.isAlive = true;

    socket.on('pong', async () => {
      socket.isAlive = true;
      if (socket.userId) {
        await presenceService.refreshHeartbeat(socket.userId);
      }
    });

    socket.on('message', async (data: Buffer) => {
      try {
        const raw = data.toString('utf-8');
        const message: ClientMessage = JSON.parse(raw);

        await handleClientMessage(socket, message);
      } catch (err: any) {
        console.error('[Socket] Error parsing or handling message:', err);
        sendError(socket, 'BAD_REQUEST', err.message || 'Invalid message format');
      }
    });

    socket.on('close', async () => {
      const userId = connectionManager.removeConnection(socket);
      if (userId) {
        console.log(`[Socket] User disconnected from node: ${userId}`);
        await presenceService.handleUserDisconnected(userId);
      }
    });

    socket.on('error', (err) => {
      console.error('[Socket] Error on socket:', err);
    });
  });
}

async function handleClientMessage(socket: AuthenticatedSocket, msg: ClientMessage): Promise<void> {
  switch (msg.type) {
    case 'AUTH': {
      const { userId } = msg.payload;
      const user = await userRepository.findById(userId);
      if (!user) {
        sendError(socket, 'UNAUTHENTICATED', `User ${userId} not found`);
        return;
      }

      socket.userId = userId;
      connectionManager.addConnection(userId, socket);

      console.log(`[Socket] User authenticated: ${user.displayName} (${userId})`);

      const ack: ServerMessage = {
        type: 'AUTH_SUCCESS',
        traceId: msg.traceId,
        payload: {
          userId,
          serverTime: new Date().toISOString(),
        },
      };
      socket.send(JSON.stringify(ack));

      await presenceService.handleUserConnected(userId);
      break;
    }

    case 'CHAT_SEND': {
      if (!socket.userId) {
        sendError(socket, 'UNAUTHENTICATED', 'Must authenticate before sending messages', msg.traceId);
        return;
      }

      const { conversationId, clientTempId, content } = msg.payload;
      if (!content || !content.trim()) {
        sendError(socket, 'BAD_REQUEST', 'Message content cannot be empty', msg.traceId);
        return;
      }

      try {
        const { message } = await chatService.sendMessage({
          conversationId,
          senderId: socket.userId,
          content: content.trim(),
          clientTempId,
        });

        const ack: ServerMessage = {
          type: 'CHAT_ACK',
          traceId: msg.traceId,
          payload: {
            clientTempId,
            messageId: message.id,
            conversationId,
            createdAt: message.createdAt,
            status: 'SENT',
          },
        };
        socket.send(JSON.stringify(ack));
      } catch (err: any) {
        sendError(socket, 'BAD_REQUEST', err.message, msg.traceId);
      }
      break;
    }

    case 'CHAT_TYPING': {
      if (!socket.userId) return;
      const { conversationId, isTyping } = msg.payload;
      await chatService.setTyping(conversationId, socket.userId, isTyping);
      break;
    }

    case 'CHAT_READ': {
      if (!socket.userId) return;
      const { conversationId, messageId } = msg.payload;
      await chatService.markAsRead(conversationId, socket.userId, messageId);
      break;
    }

    case 'HEARTBEAT_PONG': {
      socket.isAlive = true;
      if (socket.userId) {
        await presenceService.refreshHeartbeat(socket.userId);
      }
      break;
    }

    default:
      console.warn('[Socket] Unrecognized message type:', (msg as any).type);
  }
}

function sendError(socket: WebSocket, code: any, message: string, traceId?: string) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(
      JSON.stringify({
        type: 'ERROR',
        traceId,
        payload: { code, message },
      })
    );
  }
}

export type ConversationType = 'DIRECT' | 'GROUP';
export type MemberRole = 'ADMIN' | 'MEMBER';
export type MessageType = 'TEXT' | 'SYSTEM' | 'IMAGE';
export type PresenceStatus = 'ONLINE' | 'OFFLINE' | 'AWAY';

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  isOnline?: boolean;
}

export interface ConversationMember {
  conversationId: string;
  userId: string;
  role: MemberRole;
  lastReadMessageId: string | null;
  joinedAt: string;
  user?: User;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  type: MessageType;
  createdAt: string;
  sender?: User;
  // Client-specific state:
  clientTempId?: string;
  status?: 'PENDING' | 'SENT' | 'FAILED' | 'READ';
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  members?: ConversationMember[];
  lastMessage?: Message;
  unreadCount?: number;
}

export type ConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';

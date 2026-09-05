import type { Conversation, Message, User } from '../types';

export const api = {
  async fetchUsers(): Promise<User[]> {
    const res = await fetch('/api/users');
    const data = await res.json();
    return data.users;
  },

  async fetchConversations(userId: string): Promise<Conversation[]> {
    const res = await fetch(`/api/conversations?userId=${encodeURIComponent(userId)}`);
    const data = await res.json();
    return data.conversations;
  },

  async fetchMessages(
    conversationId: string,
    beforeId?: string,
    limit = 50
  ): Promise<{ messages: Message[]; nextCursor: string | null; hasMore: boolean }> {
    let url = `/api/conversations/${conversationId}/messages?limit=${limit}`;
    if (beforeId) {
      url += `&before=${encodeURIComponent(beforeId)}`;
    }
    const res = await fetch(url);
    return res.json();
  },

  async createDirectConversation(currentUserId: string, targetUserId: string): Promise<Conversation> {
    const res = await fetch('/api/conversations/direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentUserId, targetUserId }),
    });
    const data = await res.json();
    return data.conversation;
  },

  async createGroupConversation(
    currentUserId: string,
    title: string,
    memberUserIds: string[]
  ): Promise<Conversation> {
    const res = await fetch('/api/conversations/group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentUserId, title, memberUserIds }),
    });
    const data = await res.json();
    return data.conversation;
  },

  async markAsRead(conversationId: string, userId: string, messageId: string): Promise<void> {
    await fetch(`/api/conversations/${conversationId}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, messageId }),
    });
  },
};

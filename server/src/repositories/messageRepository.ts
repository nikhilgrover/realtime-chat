import { db } from '../db/database.js';
import { Message, MessageType } from '../types/domain.js';

export const messageRepository = {
  async getById(id: string): Promise<Message | null> {
    const row = await db
      .selectFrom('messages as m')
      .innerJoin('users as u', 'm.sender_id', 'u.id')
      .select([
        'm.id',
        'm.conversation_id as conversationId',
        'm.sender_id as senderId',
        'm.content',
        'm.type',
        'm.created_at as createdAt',
        'u.id as u_id',
        'u.username as u_username',
        'u.display_name as u_displayName',
        'u.avatar_url as u_avatarUrl',
        'u.created_at as u_createdAt',
      ])
      .where('m.id', '=', id)
      .executeTakeFirst();

    if (!row) return null;

    return {
      id: row.id,
      conversationId: row.conversationId,
      senderId: row.senderId,
      content: row.content,
      type: row.type as MessageType,
      createdAt: row.createdAt,
      sender: {
        id: row.u_id,
        username: row.u_username,
        displayName: row.u_displayName,
        avatarUrl: row.u_avatarUrl || undefined,
        createdAt: row.u_createdAt,
      },
    };
  },

  async createMessage(params: {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    type?: MessageType;
  }): Promise<Message> {
    await db
      .insertInto('messages')
      .values({
        id: params.id,
        conversation_id: params.conversationId,
        sender_id: params.senderId,
        content: params.content,
        type: params.type || 'TEXT',
      })
      .execute();

    return (await this.getById(params.id))!;
  },

  /**
   * System Design Insight: Programmatic Cursor-Based Pagination
   * Using Kysely, we construct the cursor query programmatically without string concatenation.
   * seeking by 'id < beforeId' where id is UUIDv7 hits the indexed B-Tree in O(log N) time.
   */
  async getMessagesByConversation(
    conversationId: string,
    limit: number = 50,
    beforeId?: string
  ): Promise<Message[]> {
    let query = db
      .selectFrom('messages as m')
      .innerJoin('users as u', 'm.sender_id', 'u.id')
      .select([
        'm.id',
        'm.conversation_id as conversationId',
        'm.sender_id as senderId',
        'm.content',
        'm.type',
        'm.created_at as createdAt',
        'u.id as u_id',
        'u.username as u_username',
        'u.display_name as u_displayName',
        'u.avatar_url as u_avatarUrl',
        'u.created_at as u_createdAt',
      ])
      .where('m.conversation_id', '=', conversationId);

    if (beforeId) {
      query = query.where('m.id', '<', beforeId);
    }

    const rows = await query.orderBy('m.id', 'desc').limit(limit).execute();

    const messages: Message[] = rows.map((r) => ({
      id: r.id,
      conversationId: r.conversationId,
      senderId: r.senderId,
      content: r.content,
      type: r.type as MessageType,
      createdAt: r.createdAt,
      sender: {
        id: r.u_id,
        username: r.u_username,
        displayName: r.u_displayName,
        avatarUrl: r.u_avatarUrl || undefined,
        createdAt: r.u_createdAt,
      },
    }));

    return messages.reverse();
  },
};

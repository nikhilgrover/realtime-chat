import { db } from '../db/database.js';
import { Conversation, ConversationMember, ConversationType, User } from '../types/domain.js';
import { v7 as uuidv7 } from 'uuid';
import { sql } from 'kysely';

export const conversationRepository = {
  async getById(id: string): Promise<Conversation | null> {
    const conv = await db
      .selectFrom('conversations')
      .select([
        'id',
        'type',
        'title',
        'created_by as createdBy',
        'created_at as createdAt',
        'updated_at as updatedAt',
      ])
      .where('id', '=', id)
      .executeTakeFirst();

    return (conv as Conversation) || null;
  },

  async findDirectConversation(userAId: string, userBId: string): Promise<Conversation | null> {
    const row = await db
      .selectFrom('conversations as c')
      .innerJoin('conversation_members as m1', 'c.id', 'm1.conversation_id')
      .innerJoin('conversation_members as m2', 'c.id', 'm2.conversation_id')
      .select([
        'c.id',
        'c.type',
        'c.title',
        'c.created_by as createdBy',
        'c.created_at as createdAt',
        'c.updated_at as updatedAt',
      ])
      .where('c.type', '=', 'DIRECT')
      .where('m1.user_id', '=', userAId)
      .where('m2.user_id', '=', userBId)
      .executeTakeFirst();

    return (row as Conversation) || null;
  },

  async createConversation(params: {
    type: ConversationType;
    title?: string | null;
    createdBy: string;
    memberUserIds: string[];
  }): Promise<Conversation> {
    const id = uuidv7();

    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('conversations')
        .values({
          id,
          type: params.type,
          title: params.title || null,
          created_by: params.createdBy,
        })
        .execute();

      for (const userId of params.memberUserIds) {
        const role = userId === params.createdBy ? 'ADMIN' : 'MEMBER';
        await trx
          .insertInto('conversation_members')
          .values({
            conversation_id: id,
            user_id: userId,
            role,
          })
          .execute();
      }
    });

    return (await this.getById(id))!;
  },

  async getMembers(conversationId: string): Promise<(ConversationMember & { user: User })[]> {
    const rows = await db
      .selectFrom('conversation_members as cm')
      .innerJoin('users as u', 'cm.user_id', 'u.id')
      .select([
        'cm.conversation_id as conversationId',
        'cm.user_id as userId',
        'cm.role',
        'cm.last_read_message_id as lastReadMessageId',
        'cm.joined_at as joinedAt',
        'u.id as u_id',
        'u.username as u_username',
        'u.display_name as u_displayName',
        'u.avatar_url as u_avatarUrl',
        'u.created_at as u_createdAt',
      ])
      .where('cm.conversation_id', '=', conversationId)
      .execute();

    return rows.map((r) => ({
      conversationId: r.conversationId,
      userId: r.userId,
      role: r.role,
      lastReadMessageId: r.lastReadMessageId,
      joinedAt: r.joinedAt,
      user: {
        id: r.u_id,
        username: r.u_username,
        displayName: r.u_displayName,
        avatarUrl: r.u_avatarUrl || undefined,
        createdAt: r.u_createdAt,
      },
    }));
  },

  async getUserConversations(
    userId: string
  ): Promise<Array<Conversation & { members: ConversationMember[]; unreadCount: number }>> {
    const convRows = await db
      .selectFrom('conversations as c')
      .innerJoin('conversation_members as cm', 'c.id', 'cm.conversation_id')
      .select([
        'c.id',
        'c.type',
        'c.title',
        'c.created_by as createdBy',
        'c.created_at as createdAt',
        'c.updated_at as updatedAt',
      ])
      .where('cm.user_id', '=', userId)
      .orderBy('c.updated_at', 'desc')
      .execute();

    const results = await Promise.all(
      convRows.map(async (conv) => {
        const members = await this.getMembers(conv.id);

        // Fetch latest message
        const lastMsgRow = await db
          .selectFrom('messages')
          .select([
            'id',
            'conversation_id as conversationId',
            'sender_id as senderId',
            'content',
            'type',
            'created_at as createdAt',
          ])
          .where('conversation_id', '=', conv.id)
          .orderBy('id', 'desc')
          .limit(1)
          .executeTakeFirst();

        // Calculate unread count
        const memberInfo = members.find((m) => m.userId === userId);
        let unreadCount = 0;

        if (memberInfo?.lastReadMessageId) {
          const unread = await db
            .selectFrom('messages')
            .select(sql<number>`count(*)`.as('count'))
            .where('conversation_id', '=', conv.id)
            .where('id', '>', memberInfo.lastReadMessageId)
            .where('sender_id', '!=', userId)
            .executeTakeFirst();

          unreadCount = Number(unread?.count || 0);
        } else {
          const unread = await db
            .selectFrom('messages')
            .select(sql<number>`count(*)`.as('count'))
            .where('conversation_id', '=', conv.id)
            .where('sender_id', '!=', userId)
            .executeTakeFirst();

          unreadCount = Number(unread?.count || 0);
        }

        return {
          ...(conv as Conversation),
          members,
          lastMessage: (lastMsgRow as any) || undefined,
          unreadCount,
        };
      })
    );

    return results;
  },

  async updateLastReadMessage(conversationId: string, userId: string, messageId: string): Promise<void> {
    await db
      .updateTable('conversation_members')
      .set({ last_read_message_id: messageId })
      .where('conversation_id', '=', conversationId)
      .where('user_id', '=', userId)
      .execute();
  },

  async touchConversation(conversationId: string): Promise<void> {
    await db
      .updateTable('conversations')
      .set({ updated_at: sql`datetime('now')` })
      .where('id', '=', conversationId)
      .execute();
  },
};

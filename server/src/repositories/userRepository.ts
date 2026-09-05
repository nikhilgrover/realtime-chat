import { db } from '../db/database.js';
import { User } from '../types/domain.js';

export const userRepository = {
  async findById(id: string): Promise<User | null> {
    const row = await db
      .selectFrom('users')
      .select([
        'id',
        'username',
        'display_name as displayName',
        'avatar_url as avatarUrl',
        'created_at as createdAt',
      ])
      .where('id', '=', id)
      .executeTakeFirst();

    return (row as User) || null;
  },

  async findByUsername(username: string): Promise<User | null> {
    const row = await db
      .selectFrom('users')
      .select([
        'id',
        'username',
        'display_name as displayName',
        'avatar_url as avatarUrl',
        'created_at as createdAt',
      ])
      .where('username', '=', username)
      .executeTakeFirst();

    return (row as User) || null;
  },

  async listAll(): Promise<User[]> {
    const rows = await db
      .selectFrom('users')
      .select([
        'id',
        'username',
        'display_name as displayName',
        'avatar_url as avatarUrl',
        'created_at as createdAt',
      ])
      .orderBy('username', 'asc')
      .execute();

    return rows as User[];
  },

  async create(user: Omit<User, 'createdAt'>): Promise<User> {
    const row = await db
      .insertInto('users')
      .values({
        id: user.id,
        username: user.username,
        display_name: user.displayName,
        avatar_url: user.avatarUrl || null,
      })
      .returning([
        'id',
        'username',
        'display_name as displayName',
        'avatar_url as avatarUrl',
        'created_at as createdAt',
      ])
      .executeTakeFirstOrThrow();

    return row as User;
  },
};

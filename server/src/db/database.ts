import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSchema } from './schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'chat.db');

export const rawDb = new Database(dbPath);

// Enable SQLite performance & concurrency PRAGMAs
rawDb.pragma('journal_mode = WAL');
rawDb.pragma('foreign_keys = ON');
rawDb.pragma('synchronous = NORMAL');

/**
 * Kysely Programmatic Query Builder Instance
 * Provides 100% compile-time type safety for SQL queries without runtime ORM bloat.
 */
export const db = new Kysely<DatabaseSchema>({
  dialect: new SqliteDialect({
    database: rawDb,
  }),
});

export function initDatabase() {
  rawDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      type TEXT CHECK(type IN ('DIRECT', 'GROUP')) NOT NULL,
      title TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT DEFAULT 'MEMBER' CHECK(role IN ('ADMIN', 'MEMBER')),
      last_read_message_id TEXT,
      joined_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id),
      content TEXT NOT NULL,
      type TEXT DEFAULT 'TEXT' CHECK(type IN ('TEXT', 'SYSTEM', 'IMAGE')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages (conversation_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members (user_id);
  `);

  // Seed sample users if empty
  const count = rawDb.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (count.count === 0) {
    const seedStmt = rawDb.prepare(
      'INSERT INTO users (id, username, display_name, avatar_url) VALUES (?, ?, ?, ?)'
    );
    seedStmt.run('user-alice', 'alice', 'Alice Chen', 'https://api.dicebear.com/7.x/bottts/svg?seed=Alice');
    seedStmt.run('user-bob', 'bob', 'Bob Smith', 'https://api.dicebear.com/7.x/bottts/svg?seed=Bob');
    seedStmt.run('user-charlie', 'charlie', 'Charlie Kim', 'https://api.dicebear.com/7.x/bottts/svg?seed=Charlie');
    console.log('[Database] Seeded 3 default users: Alice, Bob, Charlie');
  }
}

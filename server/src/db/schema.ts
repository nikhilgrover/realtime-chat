import { Generated } from 'kysely';

export interface UserTable {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  created_at: Generated<string>;
}

export interface ConversationTable {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title: string | null;
  created_by: string;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

export interface ConversationMemberTable {
  conversation_id: string;
  user_id: string;
  role: 'ADMIN' | 'MEMBER';
  last_read_message_id: string | null;
  joined_at: Generated<string>;
}

export interface MessageTable {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  type: 'TEXT' | 'SYSTEM' | 'IMAGE';
  created_at: Generated<string>;
}

export interface DatabaseSchema {
  users: UserTable;
  conversations: ConversationTable;
  conversation_members: ConversationMemberTable;
  messages: MessageTable;
}

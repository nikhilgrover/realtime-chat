import type { Conversation, User } from '../types';
import { Hash, UserPlus, Users } from 'lucide-react';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (convId: string) => void;
  currentUser: User;
  onOpenNewDirectModal: () => void;
  onOpenNewGroupModal: () => void;
  onlineUserIds: Set<string>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  currentUser,
  onOpenNewDirectModal,
  onOpenNewGroupModal,
  onlineUserIds,
}) => {
  return (
    <aside style={{
      width: '320px',
      backgroundColor: 'var(--bg-secondary)',
      borderRight: '1px solid var(--border-color)',
      display: 'flex',
      flexDirection: 'column',
      height: 'calc(100vh - 56px)',
    }}>
      {/* Action buttons header */}
      <div style={{
        padding: '1rem',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <h2 style={{ fontSize: '0.85rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
          Conversations ({conversations.length})
        </h2>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button
            title="Start 1-on-1 Direct Message"
            onClick={onOpenNewDirectModal}
            style={{
              padding: '0.35rem 0.5rem',
              backgroundColor: 'var(--bg-tertiary)',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              fontSize: '0.75rem',
              color: 'var(--text-primary)',
            }}
          >
            <UserPlus size={14} />
            <span>DM</span>
          </button>

          <button
            title="Create Group Channel"
            onClick={onOpenNewGroupModal}
            style={{
              padding: '0.35rem 0.5rem',
              backgroundColor: 'var(--bg-tertiary)',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              fontSize: '0.75rem',
              color: 'var(--text-primary)',
            }}
          >
            <Users size={14} />
            <span>Group</span>
          </button>
        </div>
      </div>

      {/* Conversation List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.5rem' }}>
        {conversations.length === 0 ? (
          <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No active conversations yet.<br />Start a DM or Group above!
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isDirect = conv.type === 'DIRECT';

            // Find other participant for 1:1
            const otherMember = isDirect
              ? conv.members?.find((m) => m.userId !== currentUser.id)
              : null;
            const partnerUser = otherMember?.user;
            const isPartnerOnline = partnerUser ? onlineUserIds.has(partnerUser.id) : false;

            const displayName = isDirect
              ? partnerUser?.displayName || 'Direct Message'
              : conv.title || 'Group Channel';

            const avatarUrl = isDirect
              ? partnerUser?.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${partnerUser?.username || 'dm'}`
              : null;

            return (
              <div
                key={conv.id}
                onClick={() => onSelectConversation(conv.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  backgroundColor: isActive ? 'var(--bg-tertiary)' : 'transparent',
                  cursor: 'pointer',
                  marginBottom: '0.25rem',
                  transition: 'background 0.15s ease',
                }}
              >
                {/* Avatar / Icon with Presence Indicator */}
                <div style={{ position: 'relative' }}>
                  {isDirect ? (
                    <img
                      src={avatarUrl!}
                      alt={displayName}
                      style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      backgroundColor: '#3b82f6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                    }}>
                      <Hash size={20} />
                    </div>
                  )}

                  {/* Presence indicator for DMs */}
                  {isDirect && (
                    <div
                      title={isPartnerOnline ? 'Online' : 'Offline'}
                      style={{
                        position: 'absolute',
                        bottom: '0',
                        right: '0',
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        backgroundColor: isPartnerOnline ? 'var(--online-green)' : 'var(--offline-gray)',
                        border: '2px solid var(--bg-secondary)',
                      }}
                    />
                  )}
                </div>

                {/* Conversation meta */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                    <span style={{
                      fontWeight: isActive ? 600 : 500,
                      fontSize: '0.9rem',
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {displayName}
                    </span>
                    {conv.lastMessage && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {new Date(conv.lastMessage.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '180px',
                    }}>
                      {conv.lastMessage
                        ? `${conv.lastMessage.sender?.displayName.split(' ')[0] || ''}: ${conv.lastMessage.content}`
                        : 'No messages yet'}
                    </span>

                    {/* Unread message count badge */}
                    {Boolean(conv.unreadCount && conv.unreadCount > 0) && (
                      <span style={{
                        backgroundColor: '#ef4444',
                        color: '#fff',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.1rem 0.45rem',
                        borderRadius: '9999px',
                        marginLeft: '0.5rem',
                      }}>
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};

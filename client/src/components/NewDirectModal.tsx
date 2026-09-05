import React from 'react';
import type { User } from '../types';
import { X } from 'lucide-react';

interface NewDirectModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: User[];
  currentUser: User;
  onSelectUser: (user: User) => void;
  onlineUserIds: Set<string>;
}

export const NewDirectModal: React.FC<NewDirectModalProps> = ({
  isOpen,
  onClose,
  users,
  currentUser,
  onSelectUser,
  onlineUserIds,
}) => {
  if (!isOpen) return null;

  const availableUsers = users.filter((u) => u.id !== currentUser.id);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.65)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 50,
      backdropFilter: 'blur(2px)',
    }}>
      <div style={{
        backgroundColor: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        width: '380px',
        maxHeight: '480px',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
      }}>
        <div style={{
          padding: '1rem',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>New Direct Message</h3>
          <button onClick={onClose} style={{ color: 'var(--text-muted)' }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '0.75rem', overflowY: 'auto', flex: 1 }}>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            Select a contact to start chatting:
          </p>
          {availableUsers.map((u) => {
            const isOnline = onlineUserIds.has(u.id);
            return (
              <div
                key={u.id}
                onClick={() => onSelectUser(u)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.65rem 0.75rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  backgroundColor: 'var(--bg-tertiary)',
                  marginBottom: '0.4rem',
                }}
              >
                <div style={{ position: 'relative' }}>
                  <img
                    src={u.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${u.username}`}
                    alt={u.displayName}
                    style={{ width: '36px', height: '36px', borderRadius: '50%' }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: '9px',
                    height: '9px',
                    borderRadius: '50%',
                    backgroundColor: isOnline ? 'var(--online-green)' : 'var(--offline-gray)',
                    border: '2px solid var(--bg-tertiary)',
                  }} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{u.displayName}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>@{u.username} • {isOnline ? 'Online' : 'Offline'}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

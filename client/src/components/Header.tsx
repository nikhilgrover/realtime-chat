import type { ConnectionState, User } from '../types';
import { Radio, Wifi, WifiOff } from 'lucide-react';

interface HeaderProps {
  currentUser: User;
  allUsers: User[];
  onSwitchUser: (user: User) => void;
  connectionState: ConnectionState;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  allUsers,
  onSwitchUser,
  connectionState,
}) => {
  const isConnected = connectionState === 'CONNECTED';
  const isReconnecting = connectionState === 'RECONNECTING' || connectionState === 'CONNECTING';

  return (
    <header style={{
      height: '56px',
      backgroundColor: 'var(--bg-secondary)',
      borderBottom: '1px solid var(--border-color)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 1.25rem',
      userSelect: 'none',
      zIndex: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{
          width: '32px',
          height: '32px',
          borderRadius: '8px',
          background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
        }}>
          <Radio size={18} />
        </div>
        <div>
          <h1 style={{ fontSize: '1rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
            PulseChat <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-muted)' }}>System Design Lab</span>
          </h1>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
        {/* Connection status indicator */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
          fontSize: '0.75rem',
          padding: '0.25rem 0.6rem',
          borderRadius: '9999px',
          backgroundColor: isConnected ? 'rgba(34, 197, 94, 0.1)' : isReconnecting ? 'rgba(234, 179, 8, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          color: isConnected ? '#22c55e' : isReconnecting ? '#eab308' : '#ef4444',
          border: `1px solid ${isConnected ? 'rgba(34, 197, 94, 0.2)' : isReconnecting ? 'rgba(234, 179, 8, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
        }}>
          {isConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
          <span style={{ fontWeight: 500 }}>
            {connectionState}
          </span>
        </div>

        {/* User Switcher Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <img
            src={currentUser.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${currentUser.username}`}
            alt={currentUser.displayName}
            style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid #3b82f6' }}
          />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Acting As:</span>
            <select
              value={currentUser.id}
              onChange={(e) => {
                const selected = allUsers.find((u) => u.id === e.target.value);
                if (selected) onSwitchUser(selected);
              }}
              style={{
                backgroundColor: 'var(--bg-tertiary)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                padding: '0.2rem 0.5rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {allUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName} (@{u.username})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </header>
  );
};

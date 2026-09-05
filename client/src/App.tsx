import React, { useState, useEffect } from 'react';
import type { Conversation, ConnectionState, Message, User } from './types';
import { api } from './services/api';
import { socketClient } from './services/socketClient';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';
import { NewDirectModal } from './components/NewDirectModal';
import { NewGroupModal } from './components/NewGroupModal';

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('DISCONNECTED');
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingMap, setTypingMap] = useState<Map<string, Set<string>>>(new Map());

  // Modals
  const [isDirectModalOpen, setIsDirectModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);

  // 1. Initial Load: Fetch users and select default user (Alice)
  useEffect(() => {
    api.fetchUsers().then((users) => {
      setAllUsers(users);
      const onlineSet = new Set(users.filter((u) => u.isOnline).map((u) => u.id));
      setOnlineUserIds(onlineSet);

      const savedUserId = localStorage.getItem('pulsechat_user_id');
      const initialUser = users.find((u) => u.id === savedUserId) || users[0];
      if (initialUser) {
        setCurrentUser(initialUser);
      }
    });
  }, []);

  const activeConversationIdRef = React.useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;

  // 2. Connect socket and fetch conversations whenever currentUser changes
  useEffect(() => {
    if (!currentUser) return;

    localStorage.setItem('pulsechat_user_id', currentUser.id);

    // Refresh conversations
    api.fetchConversations(currentUser.id).then((convs) => {
      setConversations(convs);
      if (convs.length > 0 && !activeConversationIdRef.current) {
        setActiveConversationId(convs[0].id);
      }
    });

    // Connect WebSocket
    socketClient.disconnect();
    socketClient.connect(currentUser.id);

    // Listen to status changes
    const unbindStatus = socketClient.onStatusChange(setConnectionState);

    // Listen to incoming messages for conversation sidebar updates
    const unbindMessage = socketClient.onMessage((msg: Message) => {
      setConversations((prev) => {
        const index = prev.findIndex((c) => c.id === msg.conversationId);
        if (index === -1) {
          // New conversation created externally -> reload
          api.fetchConversations(currentUser.id).then(setConversations);
          return prev;
        }

        const updated = [...prev];
        const conv = { ...updated[index] };
        conv.lastMessage = msg;
        conv.updatedAt = msg.createdAt;

        // Increment unread count if we are not actively viewing this conversation
        if (msg.senderId !== currentUser.id && msg.conversationId !== activeConversationIdRef.current) {
          conv.unreadCount = (conv.unreadCount || 0) + 1;
        }

        updated.splice(index, 1);
        return [conv, ...updated]; // Move updated conversation to top
      });
    });

    // Listen to typing status
    const unbindTyping = socketClient.onTyping(({ conversationId, userId, isTyping }) => {
      setTypingMap((prev) => {
        const next = new Map(prev);
        const users = new Set(next.get(conversationId) || []);
        if (isTyping) {
          users.add(userId);
        } else {
          users.delete(userId);
        }
        next.set(conversationId, users);
        return next;
      });
    });

    // Listen to presence updates
    const unbindPresence = socketClient.onPresence(({ userId, status }) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        if (status === 'ONLINE') {
          next.add(userId);
        } else {
          next.delete(userId);
        }
        return next;
      });
    });

    return () => {
      unbindStatus();
      unbindMessage();
      unbindTyping();
      unbindPresence();
      socketClient.disconnect();
    };
  }, [currentUser?.id]);

  // Handle switching users
  const handleSwitchUser = (user: User) => {
    setActiveConversationId(null);
    setCurrentUser(user);
  };

  // Handle opening a direct conversation
  const handleStartDirect = async (targetUser: User) => {
    if (!currentUser) return;
    setIsDirectModalOpen(false);

    const conv = await api.createDirectConversation(currentUser.id, targetUser.id);
    setConversations((prev) => {
      const existing = prev.find((c) => c.id === conv.id);
      if (existing) return prev;
      return [conv, ...prev];
    });
    setActiveConversationId(conv.id);
  };

  // Handle creating a group conversation
  const handleCreateGroup = async (title: string, memberIds: string[]) => {
    if (!currentUser) return;
    const conv = await api.createGroupConversation(currentUser.id, title, memberIds);
    setConversations((prev) => [conv, ...prev]);
    setActiveConversationId(conv.id);
  };

  // Handle selecting a conversation
  const handleSelectConversation = (convId: string) => {
    setActiveConversationId(convId);
    // Reset unread count locally
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
    );
  };

  if (!currentUser) {
    return (
      <div style={{
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)'
      }}>
        Initializing PulseChat Engine...
      </div>
    );
  }

  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;
  const currentTypingUsers = activeConversationId ? (typingMap.get(activeConversationId) || new Set()) : new Set();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header
        currentUser={currentUser}
        allUsers={allUsers}
        onSwitchUser={handleSwitchUser}
        connectionState={connectionState}
      />

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={handleSelectConversation}
          currentUser={currentUser}
          onOpenNewDirectModal={() => setIsDirectModalOpen(true)}
          onOpenNewGroupModal={() => setIsGroupModalOpen(true)}
          onlineUserIds={onlineUserIds}
        />

        <ChatArea
          key={activeConversationId || 'empty'}
          conversation={activeConversation}
          currentUser={currentUser}
          onMessageSent={() => {}}
          typingUsers={currentTypingUsers as Set<string>}
          allUsers={allUsers}
          onlineUserIds={onlineUserIds}
        />
      </div>

      <NewDirectModal
        isOpen={isDirectModalOpen}
        onClose={() => setIsDirectModalOpen(false)}
        users={allUsers}
        currentUser={currentUser}
        onSelectUser={handleStartDirect}
        onlineUserIds={onlineUserIds}
      />

      <NewGroupModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        users={allUsers}
        currentUser={currentUser}
        onCreateGroup={handleCreateGroup}
      />
    </div>
  );
};

export default App;

import React, { useState, useEffect, useRef } from 'react';
import type { Conversation, Message, User } from '../types';
import { socketClient } from '../services/socketClient';
import { api } from '../services/api';
import { Check, CheckCheck, Clock, Hash, Send, ChevronUp } from 'lucide-react';

interface ChatAreaProps {
  conversation: Conversation | null;
  currentUser: User;
  onMessageSent: (message: Message) => void;
  typingUsers: Set<string>;
  allUsers: User[];
  onlineUserIds: Set<string>;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  conversation,
  currentUser,
  typingUsers,
  allUsers,
  onlineUserIds,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputContent, setInputContent] = useState('');
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingActiveRef = useRef<boolean>(false);

  // Load message history whenever conversation changes
  useEffect(() => {
    if (!conversation) {
      setMessages([]);
      return;
    }

    // Immediately reset messages and show loading to prevent bleeding from previous chat
    setMessages([]);
    setIsLoadingHistory(true);

    let isSubscribed = true;

    api.fetchMessages(conversation.id, undefined, 50).then((data) => {
      if (!isSubscribed) return;
      setMessages(data.messages);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
      setIsLoadingHistory(false);

      // Auto-scroll to bottom on first load
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 50);

      // Mark latest message as read
      if (data.messages.length > 0) {
        const lastMsg = data.messages[data.messages.length - 1];
        if (lastMsg.senderId !== currentUser.id) {
          socketClient.sendRead(conversation.id, lastMsg.id);
        }
      }
    }).catch(() => {
      if (isSubscribed) setIsLoadingHistory(false);
    });

    return () => {
      isSubscribed = false;
    };
  }, [conversation?.id, currentUser.id]);

  // Listen to real-time events via socketClient
  useEffect(() => {
    if (!conversation) return;

    // 1. Handle incoming message broadcast
    const unbindMessage = socketClient.onMessage((newMsg) => {
      if (newMsg.conversationId !== conversation.id) return;

      setMessages((prev) => {
        // Idempotency: If this permanent message ID already exists, do not duplicate
        if (prev.some((m) => m.id === newMsg.id)) {
          return prev;
        }

        // Check if this incoming message matches a pending optimistic message
        const optimisticIndex = prev.findIndex(
          (m) =>
            (newMsg.clientTempId && m.clientTempId === newMsg.clientTempId) ||
            (m.status === 'PENDING' && m.content === newMsg.content && m.senderId === newMsg.senderId)
        );

        if (optimisticIndex !== -1) {
          const updated = [...prev];
          updated[optimisticIndex] = { ...newMsg, status: 'SENT' };
          return updated;
        }

        return [...prev, { ...newMsg, status: 'SENT' }];
      });

      // Scroll to bottom
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);

      // If from someone else, send read receipt
      if (newMsg.senderId !== currentUser.id) {
        socketClient.sendRead(conversation.id, newMsg.id);
      }
    });

    // 2. Handle message ACK (optimistic reconciliation)
    const unbindAck = socketClient.onAck((ack) => {
      if (ack.conversationId !== conversation.id) return;
      setMessages((prev) => {
        // If message was already appended/reconciled with permanent ID:
        if (prev.some((m) => m.id === ack.messageId)) {
          return prev.filter((m) => m.id !== ack.clientTempId);
        }
        return prev.map((m) =>
          m.clientTempId === ack.clientTempId
            ? { ...m, id: ack.messageId, status: 'SENT', createdAt: ack.createdAt }
            : m
        );
      });
    });

    // 3. Handle read receipts
    const unbindReceipt = socketClient.onReadReceipt((receipt) => {
      if (receipt.conversationId !== conversation.id) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === currentUser.id && m.id <= receipt.messageId
            ? { ...m, status: 'READ' }
            : m
        )
      );
    });

    return () => {
      unbindMessage();
      unbindAck();
      unbindReceipt();
    };
  }, [conversation?.id, currentUser.id]);

  // Load older messages (Cursor pagination)
  const handleLoadOlder = async () => {
    if (!conversation || !nextCursor || isLoadingHistory) return;
    setIsLoadingHistory(true);

    try {
      const data = await api.fetchMessages(conversation.id, nextCursor, 50);
      setMessages((prev) => [...data.messages, ...prev]);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Typing debouncing
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputContent(e.target.value);
    if (!conversation) return;

    if (!isTypingActiveRef.current) {
      isTypingActiveRef.current = true;
      socketClient.sendTyping(conversation.id, true);
    }

    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = window.setTimeout(() => {
      isTypingActiveRef.current = false;
      socketClient.sendTyping(conversation.id, false);
      typingTimeoutRef.current = null;
    }, 2500);
  };

  // Send message
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = inputContent.trim();
    if (!content || !conversation) return;

    const clientTempId = 'temp-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);

    // Optimistic UI update: Immediately display the message in the chat
    const optimisticMessage: Message = {
      id: clientTempId,
      clientTempId,
      conversationId: conversation.id,
      senderId: currentUser.id,
      content,
      type: 'TEXT',
      createdAt: new Date().toISOString(),
      status: 'PENDING',
      sender: currentUser,
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setInputContent('');

    // Stop typing indicator immediately
    if (isTypingActiveRef.current) {
      isTypingActiveRef.current = false;
      socketClient.sendTyping(conversation.id, false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }

    // Scroll down
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);

    // Send through WebSocket
    socketClient.sendMessage(conversation.id, clientTempId, content);
  };

  if (!conversation) {
    return (
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
      }}>
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: 'var(--bg-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1rem',
        }}>
          <Hash size={32} />
        </div>
        <p style={{ fontSize: '1.1rem', fontWeight: 500 }}>Select or create a conversation to start chatting</p>
        <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>1-on-1 Direct Messages and Group Channels supported</p>
      </div>
    );
  }

  // Determine conversation details
  const isDirect = conversation.type === 'DIRECT';
  const partnerMember = isDirect
    ? conversation.members?.find((m) => m.userId !== currentUser.id)
    : null;
  const partnerUser = partnerMember?.user;
  const isPartnerOnline = partnerUser ? onlineUserIds.has(partnerUser.id) : false;

  const title = isDirect
    ? partnerUser?.displayName || 'Direct Message'
    : conversation.title || 'Group Channel';

  // Determine typing label
  const typingUserNames = Array.from(typingUsers)
    .filter((uid) => uid !== currentUser.id)
    .map((uid) => allUsers.find((u) => u.id === uid)?.displayName || 'Someone');

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: 'calc(100vh - 56px)', backgroundColor: 'var(--bg-primary)' }}>
      {/* Conversation Top Header */}
      <div style={{
        padding: '0.75rem 1.25rem',
        borderBottom: '1px solid var(--border-color)',
        backgroundColor: 'var(--bg-secondary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {isDirect ? (
            <img
              src={partnerUser?.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${partnerUser?.username || 'dm'}`}
              alt={title}
              style={{ width: '36px', height: '36px', borderRadius: '50%' }}
            />
          ) : (
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: '#3b82f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
            }}>
              <Hash size={18} />
            </div>
          )}

          <div>
            <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>{title}</h2>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {isDirect ? (
                <>
                  <span style={{
                    display: 'inline-block',
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    backgroundColor: isPartnerOnline ? 'var(--online-green)' : 'var(--offline-gray)',
                  }} />
                  <span>{isPartnerOnline ? 'Online' : 'Offline'}</span>
                </>
              ) : (
                <span>{conversation.members?.length || 0} members</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Message Feed */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {/* Load older messages button (Cursor Pagination) */}
        {hasMore && (
          <div style={{ textAlign: 'center', margin: '0.5rem 0' }}>
            <button
              onClick={handleLoadOlder}
              disabled={isLoadingHistory}
              style={{
                fontSize: '0.75rem',
                backgroundColor: 'var(--bg-secondary)',
                padding: '0.35rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <ChevronUp size={14} />
              {isLoadingHistory ? 'Loading history...' : 'Load older messages'}
            </button>
          </div>
        )}

        {messages.length === 0 && !isLoadingHistory && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', margin: 'auto', fontSize: '0.85rem' }}>
            No messages yet. Say hello! 👋
          </div>
        )}

        {messages.map((msg) => {
          const isMe = msg.senderId === currentUser.id;
          const sender = msg.sender || allUsers.find((u) => u.id === msg.senderId);

          return (
            <div
              key={msg.id || msg.clientTempId}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMe ? 'flex-end' : 'flex-start',
                maxWidth: '75%',
                alignSelf: isMe ? 'flex-end' : 'flex-start',
              }}
            >
              {!isMe && !isDirect && (
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '0.15rem', marginLeft: '0.5rem' }}>
                  {sender?.displayName || 'User'}
                </span>
              )}

              <div style={{
                padding: '0.65rem 0.9rem',
                borderRadius: '14px',
                backgroundColor: isMe ? 'var(--bubble-sent)' : 'var(--bubble-received)',
                color: '#fff',
                fontSize: '0.9rem',
                lineHeight: '1.4',
                wordBreak: 'break-word',
                borderBottomRightRadius: isMe ? '2px' : '14px',
                borderBottomLeftRadius: isMe ? '14px' : '2px',
                boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
              }}>
                {msg.content}
              </div>

              {/* Message metadata (time & status checkmarks) */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                marginTop: '0.2rem',
                fontSize: '0.68rem',
                color: 'var(--text-muted)',
              }}>
                <span>
                  {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>

                {isMe && (
                  <span title={msg.status || 'SENT'}>
                    {msg.status === 'PENDING' ? (
                      <Clock size={11} color="var(--text-muted)" />
                    ) : msg.status === 'READ' ? (
                      <CheckCheck size={13} color="#38bdf8" />
                    ) : (
                      <Check size={13} color="var(--text-muted)" />
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Typing indicator bar */}
      <div style={{
        height: '24px',
        padding: '0 1.25rem',
        fontSize: '0.75rem',
        color: 'var(--text-secondary)',
        fontStyle: 'italic',
        display: 'flex',
        alignItems: 'center',
      }}>
        {typingUserNames.length > 0 && (
          <span>{typingUserNames.join(', ')} {typingUserNames.length > 1 ? 'are' : 'is'} typing...</span>
        )}
      </div>

      {/* Input box */}
      <form
        onSubmit={handleSendMessage}
        style={{
          padding: '0.75rem 1.25rem 1rem',
          backgroundColor: 'var(--bg-secondary)',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          gap: '0.5rem',
        }}
      >
        <input
          type="text"
          value={inputContent}
          onChange={handleInputChange}
          placeholder={`Message ${title}...`}
          style={{
            flex: 1,
            backgroundColor: 'var(--bg-tertiary)',
            color: 'var(--text-primary)',
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
          }}
        />
        <button
          type="submit"
          disabled={!inputContent.trim()}
          style={{
            backgroundColor: inputContent.trim() ? 'var(--bg-accent)' : 'var(--bg-tertiary)',
            color: '#fff',
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background 0.2s ease',
          }}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
};

import { Router } from 'express';
import { conversationRepository } from '../repositories/conversationRepository.js';
import { messageRepository } from '../repositories/messageRepository.js';
import { chatService } from '../services/ChatService.js';

export const conversationRoutes = Router();

// List all conversations for a user
conversationRoutes.get('/', async (req, res) => {
  const userId = req.query.userId as string;
  if (!userId) {
    return res.status(400).json({ error: 'Missing userId query parameter' });
  }

  const conversations = await conversationRepository.getUserConversations(userId);
  res.json({ conversations });
});

// Get or create a 1-on-1 direct conversation
conversationRoutes.post('/direct', async (req, res) => {
  const { currentUserId, targetUserId } = req.body;
  if (!currentUserId || !targetUserId) {
    return res.status(400).json({ error: 'currentUserId and targetUserId are required' });
  }

  if (currentUserId === targetUserId) {
    return res.status(400).json({ error: 'Cannot create direct conversation with yourself' });
  }

  // Check if a direct conversation already exists
  let conversation = await conversationRepository.findDirectConversation(currentUserId, targetUserId);
  if (!conversation) {
    conversation = await conversationRepository.createConversation({
      type: 'DIRECT',
      createdBy: currentUserId,
      memberUserIds: [currentUserId, targetUserId],
    });
  }

  const members = await conversationRepository.getMembers(conversation.id);
  res.json({ conversation: { ...conversation, members } });
});

// Create a group conversation
conversationRoutes.post('/group', async (req, res) => {
  const { currentUserId, title, memberUserIds } = req.body;
  if (!currentUserId || !title || !Array.isArray(memberUserIds) || memberUserIds.length === 0) {
    return res.status(400).json({ error: 'currentUserId, title, and memberUserIds are required' });
  }

  // Ensure current user is in members list
  const allMembers = Array.from(new Set([currentUserId, ...memberUserIds]));

  const conversation = await conversationRepository.createConversation({
    type: 'GROUP',
    title,
    createdBy: currentUserId,
    memberUserIds: allMembers,
  });

  const members = await conversationRepository.getMembers(conversation.id);
  res.json({ conversation: { ...conversation, members } });
});

// Cursor-based message history
conversationRoutes.get('/:id/messages', async (req, res) => {
  const conversationId = req.params.id;
  const beforeId = req.query.before as string | undefined;
  const limit = Math.min(parseInt((req.query.limit as string) || '50', 10), 100);

  const messages = await messageRepository.getMessagesByConversation(conversationId, limit, beforeId);
  const nextCursor = messages.length > 0 ? messages[0].id : null; // Oldest message in this batch

  res.json({
    conversationId,
    messages,
    nextCursor,
    hasMore: messages.length === limit,
  });
});

// Mark conversation as read
conversationRoutes.post('/:id/read', async (req, res) => {
  const conversationId = req.params.id;
  const { userId, messageId } = req.body;

  if (!userId || !messageId) {
    return res.status(400).json({ error: 'userId and messageId are required' });
  }

  await chatService.markAsRead(conversationId, userId, messageId);
  res.json({ success: true });
});

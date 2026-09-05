import { Router } from 'express';
import { userRepository } from '../repositories/userRepository.js';
import { presenceService } from '../services/PresenceService.js';

export const userRoutes = Router();

// List all users and their distributed online status
userRoutes.get('/', async (req, res) => {
  const users = await userRepository.listAll();
  const enhanced = await Promise.all(
    users.map(async (u) => ({
      ...u,
      isOnline: await presenceService.isUserOnline(u.id),
    }))
  );
  res.json({ users: enhanced });
});

// Get specific user
userRoutes.get('/:id', async (req, res) => {
  const user = await userRepository.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json({
    user: {
      ...user,
      isOnline: await presenceService.isUserOnline(user.id),
    },
  });
});

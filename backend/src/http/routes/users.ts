import { Router } from 'express';
import { z } from 'zod';

import { pool } from '../../db/pool';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router = Router();

router.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
  }

  const result = await pool.query('SELECT id, email FROM users WHERE id = $1', [userId]);
  const user = result.rows[0] as { id: string; email: string } | undefined;
  if (!user) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  }

  return res.status(200).json({ user });
});

const searchSchema = z.object({
  email: z.string().email().max(255),
});

router.get('/search', requireAuth, async (req: AuthedRequest, res) => {
  const emailRaw = req.query.email;
  if (typeof emailRaw !== 'string') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'email is required' } });
  }

  const parsed = searchSchema.safeParse({ email: emailRaw });
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid email' } });
  }

  const result = await pool.query('SELECT id, email FROM users WHERE email = $1 LIMIT 1', [parsed.data.email]);
  const user = result.rows[0] as { id: string; email: string } | undefined;
  if (!user) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  }

  return res.status(200).json({ user });
});

export { router as usersRouter };


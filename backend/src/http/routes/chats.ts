import { Router } from 'express';
import { z } from 'zod';

import { pool } from '../../db/pool';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router = Router();

const withUserSchema = z.object({
  toUserId: z.string().uuid(),
});

router.post('/with-user', requireAuth, async (req: AuthedRequest, res) => {
  const fromUserId = req.user?.id;
  if (!fromUserId) {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
  }

  const parsed = withUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid input' } });
  }

  const toUserId = parsed.data.toUserId;
  if (toUserId === fromUserId) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Cannot chat with yourself' } });
  }

  const a = fromUserId < toUserId ? fromUserId : toUserId;
  const b = fromUserId < toUserId ? toUserId : fromUserId;
  const conversationKey = `${a}:${b}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create conversation (deterministic key) if absent
    let convRes = await client.query<{ id: string }>(
      'INSERT INTO conversations(conversation_key) VALUES($1) ON CONFLICT (conversation_key) DO NOTHING RETURNING id',
      [conversationKey]
    );
    let conversationId = convRes.rows[0]?.id;

    if (!conversationId) {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM conversations WHERE conversation_key = $1',
        [conversationKey]
      );
      conversationId = existing.rows[0]?.id;
    }

    if (!conversationId) {
      throw new Error('Failed to resolve conversationId');
    }

    // Ensure both participants exist
    await client.query(
      'INSERT INTO conversation_participants(conversation_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [conversationId, fromUserId]
    );
    await client.query(
      'INSERT INTO conversation_participants(conversation_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [conversationId, toUserId]
    );

    await client.query('COMMIT');
    return res.status(200).json({ conversationId });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    // eslint-disable-next-line no-console
    console.error('with-user failed', err);
    return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to init chat' } });
  } finally {
    client.release();
  }
});

const listMessagesSchema = z.object({
  conversationId: z.string().uuid(),
});

router.get(
  '/:conversationId/messages',
  requireAuth,
  async (req: AuthedRequest, res) => {
    const fromUserId = req.user?.id;
    if (!fromUserId) {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
    }

    const parsed = listMessagesSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid conversationId' } });
    }

    const conversationId = parsed.data.conversationId;

    const limitRaw = req.query.limit;
    const beforeRaw = req.query.before;

    const limit = typeof limitRaw === 'string' ? Number(limitRaw) : 50;
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 50;

    // `before` is optional cursor: ISO timestamp of message `created_at`
    let before: Date | null = null;
    if (typeof beforeRaw === 'string' && beforeRaw.length > 0) {
      const d = new Date(beforeRaw);
      if (!isNaN(d.getTime())) before = d;
      else return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid before cursor' } });
    }

    // Access control: only participants can read messages
    const allowed = await pool.query(
      'SELECT 1 FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2',
      [conversationId, fromUserId]
    );
    if (allowed.rowCount === 0) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Conversation not found' } });
    }

    if (before) {
      const result = await pool.query<{
        id: string;
        sender_user_id: string;
        body: string;
        kind: string;
        sent_at: Date;
        created_at: Date;
      }>(
        `SELECT id, sender_user_id, body, kind, sent_at, created_at
         FROM messages
         WHERE conversation_id = $1 AND created_at < $2
         ORDER BY created_at DESC
         LIMIT $3`,
        [conversationId, before.toISOString(), safeLimit]
      );

      const messages = result.rows
        .reverse()
        .map((m) => ({
          messageId: m.id,
          senderUserId: m.sender_user_id,
          body: m.body,
          kind: m.kind,
          sentAt: m.sent_at.toISOString(),
          createdAt: m.created_at.toISOString(),
        }));

      return res.status(200).json({ messages });
    }

    const result = await pool.query<{
      id: string;
      sender_user_id: string;
      body: string;
      kind: string;
      sent_at: Date;
      created_at: Date;
    }>(
      `SELECT id, sender_user_id, body, kind, sent_at, created_at
       FROM messages
       WHERE conversation_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [conversationId, safeLimit]
    );

    const messages = result.rows
      .reverse()
      .map((m) => ({
        messageId: m.id,
        senderUserId: m.sender_user_id,
        body: m.body,
        kind: m.kind,
        sentAt: m.sent_at.toISOString(),
        createdAt: m.created_at.toISOString(),
      }));

    return res.status(200).json({ messages });
  }
);

export { router as chatsRouter };


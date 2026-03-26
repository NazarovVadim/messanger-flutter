import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

import { pool } from '../../db/pool';

const router = Router();

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(72),
});

const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(72),
});

function signAccessToken(args: { userId: string; email?: string }) {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET not configured');

  return jwt.sign(
    { sub: args.userId, email: args.email },
    secret,
    { expiresIn: '7d' }
  );
}

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid input' } });
  }

  const { email, password } = parsed.data;
  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const result = await pool.query(
      'INSERT INTO users(email, password_hash) VALUES($1, $2) RETURNING id, email',
      [email, passwordHash]
    );

    const user = result.rows[0] as { id: string; email: string };
    const accessToken = signAccessToken({ userId: user.id, email: user.email });
    return res.status(201).json({ user: { id: user.id, email: user.email }, accessToken });
  } catch (err: any) {
    // Postgres unique violation code
    if (err?.code === '23505') {
      return res.status(409).json({ error: { code: 'EMAIL_TAKEN', message: 'Email already registered' } });
    }
    // eslint-disable-next-line no-console
    console.error('register failed', err);
    return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Registration failed' } });
  }
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid input' } });
  }

  const { email, password } = parsed.data;

  const result = await pool.query('SELECT id, email, password_hash FROM users WHERE email = $1', [email]);
  const user = result.rows[0] as { id: string; email: string; password_hash: string } | undefined;

  if (!user) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  }

  const accessToken = signAccessToken({ userId: user.id, email: user.email });
  return res.status(200).json({ user: { id: user.id, email: user.email }, accessToken });
});

export { router as authRouter };


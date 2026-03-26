import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { applyMigrations } from './db/migrate';
import { authRouter } from './http/routes/auth';
import { usersRouter } from './http/routes/users';
import { chatsRouter } from './http/routes/chats';
import { setupWebSocket } from './ws/server';

const PORT = Number(process.env.PORT ?? 8080);

const app = express();
app.use(cors());
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
  })
);

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/chats', chatsRouter);

const server = http.createServer(app);

setupWebSocket(server);

// Применяем миграции до открытия порта.
// В MVP это упрощает старт разработки.
applyMigrations()
  .then(() => {
    server.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Backend listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to apply migrations:', err);
    process.exit(1);
  });


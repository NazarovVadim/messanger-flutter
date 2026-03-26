"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const migrate_1 = require("./db/migrate");
const auth_1 = require("./http/routes/auth");
const users_1 = require("./http/routes/users");
const chats_1 = require("./http/routes/chats");
const server_1 = require("./ws/server");
const PORT = Number(process.env.PORT ?? 8080);
const app = (0, express_1.default)();
app.use((0, cors_1.default)());
app.use((0, helmet_1.default)());
app.use(express_1.default.json({ limit: '1mb' }));
app.use((0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    limit: 200,
}));
app.get('/health', (_req, res) => {
    res.json({ ok: true });
});
app.use('/api/auth', auth_1.authRouter);
app.use('/api/users', users_1.usersRouter);
app.use('/api/chats', chats_1.chatsRouter);
const server = http_1.default.createServer(app);
(0, server_1.setupWebSocket)(server);
// Применяем миграции до открытия порта.
// В MVP это упрощает старт разработки.
(0, migrate_1.applyMigrations)()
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

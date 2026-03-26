"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupWebSocket = setupWebSocket;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const ws_1 = require("ws");
const zod_1 = require("zod");
const pool_1 = require("../db/pool");
const connectionMap_1 = require("./connectionMap");
const authedUserIdByWs = new WeakMap();
const authSchema = zod_1.z.object({
    token: zod_1.z.string().min(10).max(4000),
});
const sendMessageSchema = zod_1.z.object({
    toUserId: zod_1.z.string().uuid(),
    clientMessageId: zod_1.z.string().min(1).max(128),
    body: zod_1.z.string().min(1).max(8000),
    // sentAt is optional ISO timestamp from client
    sentAt: zod_1.z.string().datetime().optional(),
});
function send(ws, message) {
    ws.send(JSON.stringify(message));
}
function sendError(ws, args) {
    send(ws, { type: 'ws.error', requestId: args.requestId, payload: { code: args.code, message: args.message } });
}
function isOriginAllowed(origin) {
    const raw = process.env.WS_ALLOWED_ORIGINS;
    if (!raw)
        return true; // dev-friendly
    const allowed = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    if (allowed.includes('*'))
        return true;
    if (!origin)
        return true; // mobile clients often don't send Origin reliably
    return allowed.includes(origin);
}
async function ensureConversation(client, fromUserId, toUserId) {
    const a = fromUserId < toUserId ? fromUserId : toUserId;
    const b = fromUserId < toUserId ? toUserId : fromUserId;
    const conversationKey = `${a}:${b}`;
    const convRes = await client.query('INSERT INTO conversations(conversation_key) VALUES($1) ON CONFLICT (conversation_key) DO NOTHING RETURNING id', [conversationKey]);
    let conversationId = convRes.rows[0]?.id;
    if (!conversationId) {
        const existing = await client.query('SELECT id FROM conversations WHERE conversation_key = $1', [conversationKey]);
        conversationId = existing.rows[0]?.id;
    }
    if (!conversationId)
        throw new Error('Failed to ensure conversation');
    await client.query('INSERT INTO conversation_participants(conversation_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [conversationId, fromUserId]);
    await client.query('INSERT INTO conversation_participants(conversation_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [conversationId, toUserId]);
    return conversationId;
}
function setupWebSocket(server) {
    const wss = new ws_1.WebSocketServer({ server, path: '/ws' });
    wss.on('connection', (ws, req) => {
        const origin = req.headers.origin?.toString();
        if (!isOriginAllowed(origin)) {
            ws.close(1008, 'Origin not allowed');
            return;
        }
        send(ws, { type: 'ws.connected', payload: {} });
        ws.on('message', async (data) => {
            const raw = data.toString('utf8');
            let msg;
            try {
                msg = JSON.parse(raw);
            }
            catch {
                // Ignore garbage
                return;
            }
            const { type, requestId } = msg;
            const payload = msg.payload;
            if (type === 'auth.authenticate') {
                const parsed = authSchema.safeParse(payload);
                if (!parsed.success) {
                    sendError(ws, { code: 'BAD_REQUEST', message: 'Invalid auth payload', requestId });
                    return;
                }
                const secret = process.env.JWT_ACCESS_SECRET;
                if (!secret) {
                    sendError(ws, { code: 'SERVER_ERROR', message: 'JWT secret not configured', requestId });
                    return;
                }
                try {
                    const verified = jsonwebtoken_1.default.verify(parsed.data.token, secret);
                    if (!verified.sub) {
                        sendError(ws, { code: 'UNAUTHENTICATED', message: 'Invalid token', requestId });
                        return;
                    }
                    const userId = verified.sub;
                    authedUserIdByWs.set(ws, userId);
                    (0, connectionMap_1.addUserSocket)(userId, ws);
                    send(ws, { type: 'ws.ready', requestId, payload: { userId } });
                }
                catch {
                    sendError(ws, { code: 'UNAUTHENTICATED', message: 'Invalid token', requestId });
                }
                return;
            }
            const authedUserId = authedUserIdByWs.get(ws);
            if (!authedUserId) {
                sendError(ws, { code: 'UNAUTHENTICATED', message: 'Authenticate first', requestId });
                return;
            }
            if (type === 'chat.message.send') {
                const parsed = sendMessageSchema.safeParse(payload);
                if (!parsed.success) {
                    sendError(ws, { code: 'BAD_REQUEST', message: 'Invalid message payload', requestId });
                    return;
                }
                const { toUserId, clientMessageId, body, sentAt } = parsed.data;
                const toUser = await pool_1.pool.query('SELECT id FROM users WHERE id = $1', [toUserId]);
                if (toUser.rowCount === 0) {
                    sendError(ws, { code: 'NOT_FOUND', message: 'User not found', requestId });
                    return;
                }
                const finalSentAt = sentAt ? new Date(sentAt) : new Date();
                const client = await pool_1.pool.connect();
                try {
                    await client.query('BEGIN');
                    const conversationId = await ensureConversation(client, authedUserId, toUserId);
                    const inserted = await client.query(`INSERT INTO messages(conversation_id, sender_user_id, body, kind, sent_at)
             VALUES($1, $2, $3, 'text', $4)
             RETURNING id`, [conversationId, authedUserId, body, finalSentAt.toISOString()]);
                    const messageId = inserted.rows[0]?.id;
                    if (!messageId)
                        throw new Error('Failed to insert message');
                    await client.query('COMMIT');
                    // Ack sender
                    send(ws, {
                        type: 'chat.message.ack',
                        requestId,
                        payload: { clientMessageId, messageId, conversationId },
                    });
                    // Deliver to receiver if connected
                    const sockets = (0, connectionMap_1.getUserSockets)(toUserId);
                    if (sockets.size > 0) {
                        const event = {
                            type: 'chat.message.new',
                            payload: {
                                messageId,
                                conversationId,
                                fromUserId: authedUserId,
                                body,
                                sentAt: finalSentAt.toISOString(),
                            },
                        };
                        for (const sock of sockets) {
                            if (sock.readyState === ws_1.WebSocket.OPEN) {
                                send(sock, event);
                            }
                        }
                    }
                }
                catch (err) {
                    await client.query('ROLLBACK').catch(() => undefined);
                    // eslint-disable-next-line no-console
                    console.error('chat.message.send failed', err);
                    sendError(ws, { code: 'SERVER_ERROR', message: 'Failed to send message', requestId });
                }
                finally {
                    client.release();
                }
                return;
            }
            // Unknown type
            sendError(ws, { code: 'BAD_REQUEST', message: `Unknown type: ${type}`, requestId });
        });
        ws.on('close', () => {
            const userId = authedUserIdByWs.get(ws);
            if (!userId)
                return;
            (0, connectionMap_1.removeUserSocket)(userId, ws);
            authedUserIdByWs.delete(ws);
        });
    });
    return wss;
}

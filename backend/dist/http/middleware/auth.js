"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
function getBearerToken(req) {
    const header = req.header('authorization');
    if (!header)
        return null;
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match?.[1] ?? null;
}
function requireAuth(req, res, next) {
    const token = getBearerToken(req);
    if (!token) {
        return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Missing token' } });
    }
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) {
        return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'JWT secret not configured' } });
    }
    try {
        const payload = jsonwebtoken_1.default.verify(token, secret);
        if (!payload.sub) {
            return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
        }
        req.user = { id: payload.sub, email: payload.email };
        return next();
    }
    catch {
        return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
    }
}

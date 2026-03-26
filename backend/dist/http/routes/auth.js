"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const pool_1 = require("../../db/pool");
const router = (0, express_1.Router)();
exports.authRouter = router;
const registerSchema = zod_1.z.object({
    email: zod_1.z.string().email().max(255),
    password: zod_1.z.string().min(6).max(72),
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email().max(255),
    password: zod_1.z.string().min(6).max(72),
});
function signAccessToken(args) {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret)
        throw new Error('JWT_ACCESS_SECRET not configured');
    return jsonwebtoken_1.default.sign({ sub: args.userId, email: args.email }, secret, { expiresIn: '7d' });
}
router.post('/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid input' } });
    }
    const { email, password } = parsed.data;
    const passwordHash = await bcryptjs_1.default.hash(password, 10);
    try {
        const result = await pool_1.pool.query('INSERT INTO users(email, password_hash) VALUES($1, $2) RETURNING id, email', [email, passwordHash]);
        const user = result.rows[0];
        const accessToken = signAccessToken({ userId: user.id, email: user.email });
        return res.status(201).json({ user: { id: user.id, email: user.email }, accessToken });
    }
    catch (err) {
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
    const result = await pool_1.pool.query('SELECT id, email, password_hash FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }
    const ok = await bcryptjs_1.default.compare(password, user.password_hash);
    if (!ok) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }
    const accessToken = signAccessToken({ userId: user.id, email: user.email });
    return res.status(200).json({ user: { id: user.id, email: user.email }, accessToken });
});

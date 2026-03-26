"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.usersRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const pool_1 = require("../../db/pool");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
exports.usersRouter = router;
router.get('/me', auth_1.requireAuth, async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
    }
    const result = await pool_1.pool.query('SELECT id, email FROM users WHERE id = $1', [userId]);
    const user = result.rows[0];
    if (!user) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    }
    return res.status(200).json({ user });
});
const searchSchema = zod_1.z.object({
    email: zod_1.z.string().email().max(255),
});
router.get('/search', auth_1.requireAuth, async (req, res) => {
    const emailRaw = req.query.email;
    if (typeof emailRaw !== 'string') {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'email is required' } });
    }
    const parsed = searchSchema.safeParse({ email: emailRaw });
    if (!parsed.success) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid email' } });
    }
    const result = await pool_1.pool.query('SELECT id, email FROM users WHERE email = $1 LIMIT 1', [parsed.data.email]);
    const user = result.rows[0];
    if (!user) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    }
    return res.status(200).json({ user });
});

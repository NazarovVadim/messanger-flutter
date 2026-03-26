"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
const pg_1 = require("pg");
function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required env var: ${name}`);
    }
    return value;
}
const connectionString = requireEnv('DATABASE_URL');
exports.pool = new pg_1.Pool({
    connectionString,
    max: 10,
});

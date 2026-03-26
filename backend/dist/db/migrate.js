"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyMigrations = applyMigrations;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const pool_1 = require("./pool");
async function applyMigrations() {
    const migrationsDir = path_1.default.resolve(process.cwd(), 'migrations');
    const files = fs_1.default
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();
    const client = await pool_1.pool.connect();
    try {
        for (const fileName of files) {
            const already = await client.query('SELECT 1 FROM schema_migrations WHERE file_name = $1', [fileName]);
            if (already.rows.length > 0)
                continue;
            const sqlPath = path_1.default.join(migrationsDir, fileName);
            const sql = fs_1.default.readFileSync(sqlPath, 'utf8');
            await client.query('BEGIN');
            await client.query(sql);
            await client.query('INSERT INTO schema_migrations(file_name) VALUES ($1)', [fileName]);
            await client.query('COMMIT');
        }
    }
    catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    }
    finally {
        client.release();
    }
}

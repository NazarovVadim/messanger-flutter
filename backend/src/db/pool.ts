import { Pool } from 'pg';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

const connectionString = requireEnv('DATABASE_URL');

export const pool = new Pool({
  connectionString,
  max: 10,
});


import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const isServerless = Boolean(
    process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const rawSsl = (process.env.SQL_SSL || '').trim().toLowerCase();
  const useSsl = rawSsl === 'true' || rawSsl === '1' || rawSsl === 'require';

  return {
    host: process.env.SQL_HOST,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: isServerless ? 7000 : 30000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err: any) => {
      const message = err?.message || '';
      if (
        message.includes('Connection terminated unexpectedly') ||
        err?.code === 'ECONNRESET'
      ) {
        return;
      }
      console.error('SQL pool error:', message);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });

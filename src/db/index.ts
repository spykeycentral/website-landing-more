import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      // Cloud SQL Developer Edition terminates idle connections during scale-to-zero or maintenance (57P01).
      // pg.Pool discards dead idle clients automatically, so only log unexpected errors as errors.
      if (
        err?.code === '57P01' ||
        err?.code === '57P02' ||
        err?.code === '57P03' ||
        err?.message?.includes('terminating connection due to administrator command')
      ) {
        console.warn('Idle SQL pool client closed by database:', err.message);
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

export async function closePool() {
  if (global._postgresPool) {
    const activePool = global._postgresPool;
    global._postgresPool = undefined;
    await activePool.end();
  }
}

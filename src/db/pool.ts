import pg from 'pg';
import type { Pool, PoolClient } from 'pg';
import type { DatabaseConfig } from '../config.js';

export type Db = Pool;
export type DbClient = PoolClient;

export const createPool = ({ databaseUrl }: DatabaseConfig): Db =>
  new pg.Pool({ connectionString: databaseUrl, max: 4 });

export const withTransaction = async <T>(
  pool: Db,
  run: (client: DbClient) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await run(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
};

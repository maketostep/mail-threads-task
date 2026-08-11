import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withTransaction, type Db, type DbClient } from './pool.js';

// общий замок на все процессы, чтобы одну миграцию не накатили дважды
const MIGRATION_LOCK_ID = 8_014_233;

const createRegistry = async (pool: Db): Promise<void> => {
  await pool.query(`
    create table if not exists schema_migrations (
        name       text primary key,
        applied_at timestamptz not null default now()
    )
  `);
};

const isApplied = async (client: DbClient, name: string): Promise<boolean> => {
  const { rowCount } = await client.query('select 1 from schema_migrations where name = $1', [
    name,
  ]);
  return rowCount === 1;
};

const applyOne = async (pool: Db, dir: string, name: string): Promise<boolean> =>
  withTransaction(pool, async (client) => {
    await client.query('select pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    if (await isApplied(client, name)) return false;
    await client.query(await readFile(join(dir, name), 'utf8'));
    await client.query('insert into schema_migrations (name) values ($1)', [name]);
    return true;
  });

export const runMigrations = async (pool: Db, dir: string): Promise<readonly string[]> => {
  await createRegistry(pool);
  const files = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const name of files) {
    if (await applyOne(pool, dir, name)) applied.push(name);
  }
  return applied;
};

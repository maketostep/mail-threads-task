import type { Db, DbClient } from './pool.js';

export type PipelineState = {
  readonly nextCursor: string | null;
  readonly feedCompleted: boolean;
  readonly resolved: boolean;
};

type StateRow = {
  next_cursor: string | null;
  feed_completed_at: Date | null;
  resolved_at: Date | null;
};

export const loadState = async (pool: Db): Promise<PipelineState> => {
  const { rows } = await pool.query<StateRow>(
    'select next_cursor, feed_completed_at, resolved_at from ingest_state where id = 1',
  );
  const row = rows[0];
  if (row === undefined) throw new Error('строка ingest_state отсутствует: миграции не применены');
  return {
    nextCursor: row.next_cursor,
    feedCompleted: row.feed_completed_at !== null,
    resolved: row.resolved_at !== null,
  };
};

export const saveCursor = async (client: DbClient, cursor: string): Promise<void> => {
  await client.query('update ingest_state set next_cursor = $1 where id = 1', [cursor]);
};

export const markFeedCompleted = async (client: DbClient): Promise<void> => {
  await client.query(
    'update ingest_state set next_cursor = null, feed_completed_at = now() where id = 1',
  );
};

export const markResolved = async (client: DbClient): Promise<void> => {
  await client.query('update ingest_state set resolved_at = now() where id = 1');
};

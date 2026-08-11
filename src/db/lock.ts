import type { Db } from './pool.js';

// замок на весь конвейер. данные два воркера не побьют (вставка идемпотентна),
// но пойдут по ленте параллельно и перетрут друг другу курсор.
// замок сессионный, убьешь процесс - постгрес сам отпустит
const WORKER_LOCK_ID = 8_014_234;

export type LockOutcome = 'done' | 'busy';

export const withWorkerLock = async (pool: Db, run: () => Promise<void>): Promise<LockOutcome> => {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      'select pg_try_advisory_lock($1) as locked',
      [WORKER_LOCK_ID],
    );
    if (rows[0]?.locked !== true) return 'busy';
    try {
      await run();
      return 'done';
    } finally {
      await client.query('select pg_advisory_unlock($1)', [WORKER_LOCK_ID]);
    }
  } finally {
    client.release();
  }
};

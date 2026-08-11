import { join } from 'node:path';
import { loadWorkerConfig, type DatabaseConfig, type ProviderConfig } from './config.js';
import { insertMessages, readLinks, writeAssignments } from './db/messages.js';
import { withWorkerLock } from './db/lock.js';
import { runMigrations } from './db/migrate.js';
import { createPool, withTransaction, type Db } from './db/pool.js';
import { loadState, markFeedCompleted, markResolved, saveCursor } from './db/state.js';
import { runIngest } from './ingest/run.js';
import { failure, info } from './log.js';
import { createProviderClient } from './provider/client.js';
import type { MailMessage } from './provider/types.js';
import { resolveThreads } from './threads/resolve.js';

const MIGRATIONS_DIR = join(__dirname, '..', 'migrations');
const PROGRESS_EVERY_PAGES = 100;

// тут письма и "курсор" идут одной транзой, чтобы все записалось (чек ошибки) todo: ДОДЕЛАТЬ
const savePage =
  (pool: Db) =>
  async (messages: readonly MailMessage[], nextCursor: string | null): Promise<number> =>
    withTransaction(pool, async (client) => {
      const stored = await insertMessages(client, messages);
      if (nextCursor === null) await markFeedCompleted(client);
      else await saveCursor(client, nextCursor);
      return stored;
    });

const ingest = async (pool: Db, config: ProviderConfig): Promise<void> => {
  const fetchPage = createProviderClient(config, (event) =>
    info(`повтор ${event.attempt}: ${event.reason}, пауза ${event.delayMs} мс`),
  );
  const result = await runIngest({
    fetchPage,
    loadState: () => loadState(pool),
    savePage: savePage(pool),
    onProgress: ({ pages, received, stored }) => {
      if (pages % PROGRESS_EVERY_PAGES === 0)
        info(`страниц ${pages}, получено ${received}, новых ${stored}`);
    },
  });
  info(
    `лента пройдена: страниц ${result.pages}, получено ${result.received}, новых писем ${result.stored}`,
  );
};

// весь разбор одной транзой: снаружи либо виден целиком, либо не виден вообще
const resolve = async (pool: Db): Promise<void> => {
  const stats = await withTransaction(pool, async (client) => {
    const result = await resolveThreads({
      readLinks: (after, limit) => readLinks(client, after, limit),
      writeAssignments: (rows) => writeAssignments(client, rows),
    });
    await markResolved(client);
    return result;
  });
  info(`разговоры собраны: писем ${stats.messages}, разговоров ${stats.threads}`);
};

const run = async (config: DatabaseConfig & ProviderConfig, pool: Db): Promise<void> => {
  const applied = await runMigrations(pool, MIGRATIONS_DIR);
  if (applied.length > 0) info(`применены миграции: ${applied.join(', ')}`);
  await ingest(pool, config);
  const state = await loadState(pool);
  if (state.resolved) info('разговоры уже собраны, шаг пропущен');
  else await resolve(pool);
};

const main = async (): Promise<void> => {
  const config = loadWorkerConfig();
  const pool = createPool(config);
  try {
    const outcome = await withWorkerLock(pool, () => run(config, pool));
    if (outcome === 'busy') info('над этой базой уже работает другой worker, выходим');
  } finally {
    await pool.end();
  }
};

main().catch((error: unknown) => {
  failure('worker остановлен', error);
  process.exitCode = 1;
});

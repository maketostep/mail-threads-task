import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { loadExporterConfig } from './config.js';
import { readExportRows, type ExportRow } from './db/messages.js';
import { createPool, type Db } from './db/pool.js';
import { loadState } from './db/state.js';
import { failure, info } from './log.js';

const BATCH_SIZE = 10_000;

const toLine = (row: ExportRow): string =>
  `${JSON.stringify({
    external_id: row.externalId,
    thread_key: row.threadKey,
    parent_id: row.parentId ?? '',
    sent_at: row.sentAt.toISOString(),
    subject: row.subject,
  })}\n`;

const writeAll = async (pool: Db, path: string): Promise<number> => {
  await mkdir(dirname(path), { recursive: true });
  const file = createWriteStream(path, { encoding: 'utf8' });
  let after: string | null = null;
  let written = 0;
  try {
    for (;;) {
      const rows = await readExportRows(pool, after, BATCH_SIZE);
      const last = rows.at(-1);
      if (last === undefined) break;
      if (!file.write(rows.map(toLine).join(''))) await once(file, 'drain');
      written += rows.length;
      after = last.externalId;
    }
  } finally {
    file.end();
    await once(file, 'close');
  }
  return written;
};

const main = async (): Promise<void> => {
  const config = loadExporterConfig();
  const pool = createPool(config);
  try {
    const state = await loadState(pool);
    if (!state.resolved)
      throw new Error('разговоры еще не собраны: сначала выполните docker compose up worker');
    const written = await writeAll(pool, config.outputPath);
    info(`записано писем: ${written} -> ${config.outputPath}`);
  } finally {
    await pool.end();
  }
};

main().catch((error: unknown) => {
  failure('exporter остановлен', error);
  process.exitCode = 1;
});

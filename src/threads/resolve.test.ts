import { describe, expect, it } from 'vitest';
import type { MessageLinks } from './links.js';
import { resolveThreads, type ThreadAssignment } from './resolve.js';

const message = (
  externalId: string,
  inReplyTo: string | null,
  references: readonly string[] = [],
): MessageLinks => ({
  externalId,
  inReplyTo,
  references,
});

// отдает пачками по возрастанию id, как база
const reader = (messages: readonly MessageLinks[]) => {
  const ordered = [...messages].sort((left, right) =>
    left.externalId.localeCompare(right.externalId),
  );
  return async (after: string | null, limit: number): Promise<readonly MessageLinks[]> =>
    ordered.filter((item) => after === null || item.externalId > after).slice(0, limit);
};

const run = async (messages: readonly MessageLinks[]): Promise<Map<string, ThreadAssignment>> => {
  const written = new Map<string, ThreadAssignment>();
  await resolveThreads({
    readLinks: reader(messages),
    writeAssignments: async (rows) => {
      for (const row of rows) written.set(row.externalId, row);
    },
    batchSize: 2,
  });
  return written;
};

describe('resolveThreads', () => {
  it('объединяет два независимых разговора, когда приходит письмо со ссылками на оба', async () => {
    const result = await run([
      message('<a>', null),
      message('<b>', '<a>', ['<a>']),
      message('<d>', null),
      message('<c>', '<d>', ['<d>']),
      message('<e>', '<b>', ['<b>', '<d>']),
    ]);

    const keys = new Set([...result.values()].map((row) => row.threadKey));
    expect(keys.size).toBe(1);
    expect(result.get('<e>')?.parentId).toBe('<b>');
  });

  it('оставляет в одном разговоре письма, ссылающиеся на общего отсутствующего предка', async () => {
    const result = await run([
      message('<b>', '<missing>', ['<missing>']),
      message('<c>', '<missing>', ['<missing>']),
    ]);

    expect(result.get('<b>')?.threadKey).toBe(result.get('<c>')?.threadKey);
    expect(result.get('<b>')?.parentId).toBeNull();
  });

  it('разводит письма без общих ссылок по разным разговорам', async () => {
    const result = await run([message('<a>', null), message('<b>', null)]);

    expect(result.get('<a>')?.threadKey).not.toBe(result.get('<b>')?.threadKey);
  });
});

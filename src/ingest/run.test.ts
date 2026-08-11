import { describe, expect, it } from 'vitest';
import type { FeedPage, MailMessage } from '../provider/types.js';
import { runIngest, type IngestState } from './run.js';

const message = (externalId: string): MailMessage => ({
  externalId,
  subject: 'тема',
  sender: 'a@example.com',
  recipients: ['b@example.com'],
  sentAt: new Date('2025-01-01T00:00:00.000Z'),
  inReplyTo: null,
  references: [],
});

const page = (ids: readonly string[], nextCursor: string | null): FeedPage => ({
  items: ids.map(message),
  nextCursor,
});

// ласт стр отдает next_cursor === null
const feed = new Map<string | null, FeedPage>([
  [null, page(['<a>', '<b>'], 'c1')],
  ['c1', page(['<c>'], 'c2')],
  ['c2', page(['<d>', '<e>'], null)],
]);

const harness = (state: IngestState) => {
  const requested: (string | null)[] = [];
  const saved: string[] = [];
  return {
    requested,
    saved,
    deps: {
      fetchPage: async (cursor: string | null) => {
        requested.push(cursor);
        const next = feed.get(cursor);
        if (next === undefined) throw new Error(`неизвестный курсор: ${String(cursor)}`);
        return next;
      },
      loadState: async () => state,
      savePage: async (messages: readonly MailMessage[]) => {
        saved.push(...messages.map((item) => item.externalId));
        return messages.length;
      },
    },
  };
};

describe('runIngest', () => {
  it('идет до конца ленты и останавливается только на пустом курсоре', async () => {
    const { deps, requested, saved } = harness({
      nextCursor: null,
      feedCompleted: false,
    });

    const progress = await runIngest(deps);

    expect(requested).toEqual([null, 'c1', 'c2']);
    expect(saved).toEqual(['<a>', '<b>', '<c>', '<d>', '<e>']);
    expect(progress.pages).toBe(3);
  });

  it('продолжает с сохраненного курсора и не перечитывает пройденные страницы', async () => {
    const { deps, requested, saved } = harness({
      nextCursor: 'c2',
      feedCompleted: false,
    });

    await runIngest(deps);

    expect(requested).toEqual(['c2']);
    expect(saved).toEqual(['<d>', '<e>']);
  });

  it('не делает ни одного обращения, если лента уже пройдена', async () => {
    const { deps, requested } = harness({
      nextCursor: null,
      feedCompleted: true,
    });

    const progress = await runIngest(deps);

    expect(requested).toEqual([]);
    expect(progress).toEqual({ pages: 0, received: 0, stored: 0 });
  });
});

import type { FetchPage } from '../provider/client.js';
import type { MailMessage } from '../provider/types.js';

export type IngestState = {
  readonly nextCursor: string | null;
  readonly feedCompleted: boolean;
};

export type IngestProgress = {
  readonly pages: number;
  readonly received: number;
  readonly stored: number;
};

export type IngestDeps = {
  readonly fetchPage: FetchPage;
  readonly loadState: () => Promise<IngestState>;
  // пишет письма и курсор одной транзой. null = лента кончилась
  readonly savePage: (
    messages: readonly MailMessage[],
    nextCursor: string | null,
  ) => Promise<number>;
  readonly onProgress?: (progress: IngestProgress) => void;
};

export const runIngest = async (deps: IngestDeps): Promise<IngestProgress> => {
  const state = await deps.loadState();
  let progress: IngestProgress = { pages: 0, received: 0, stored: 0 };
  if (state.feedCompleted) return progress;

  let cursor = state.nextCursor;
  for (;;) {
    const page = await deps.fetchPage(cursor);
    const stored = await deps.savePage(page.items, page.nextCursor);
    progress = {
      pages: progress.pages + 1,
      received: progress.received + page.items.length,
      stored: progress.stored + stored,
    };
    deps.onProgress?.(progress);
    if (page.nextCursor === null) return progress;
    cursor = page.nextCursor;
  }
};

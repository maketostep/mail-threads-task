import type { ProviderConfig } from '../config.js';
import { parsePage, ProviderFormatError, type FeedPage } from './types.js';

export type FetchPage = (cursor: string | null) => Promise<FeedPage>;

export type RetryEvent = {
  readonly reason: string;
  readonly attempt: number;
  readonly delayMs: number;
};

// заглушка
export class ProviderError extends Error {}

const MAX_ATTEMPTS = 10;
const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 8_000;

type Attempt =
  | { readonly kind: 'page'; readonly page: FeedPage }
  | {
      readonly kind: 'retry';
      readonly reason: string;
      readonly waitMs: number;
    };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const backoffMs = (attempt: number): number =>
  Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS) + Math.floor(Math.random() * 200);

// продлеваем если ретрай после ошибки чтоб не нагружать
const retryAfterMs = (header: string | null): number => {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 + 250 : 1_000;
};

// держим частоту запросов чтоб не перегружать сервак (ЭТО НЕ РЕТРАЙ)
const createPacer = (requestsPerSecond: number) => {
  const intervalMs = 1_000 / requestsPerSecond;
  let nextAllowedAt = 0;
  return {
    wait: async (): Promise<void> => {
      const now = Date.now();
      if (nextAllowedAt > now) await sleep(nextAllowedAt - now);
      nextAllowedAt = Math.max(now, nextAllowedAt) + intervalMs;
    },
    postpone: (ms: number): void => {
      nextAllowedAt = Math.max(nextAllowedAt, Date.now() + ms);
    },
  };
};

const buildUrl = (config: ProviderConfig, cursor: string | null): string => {
  const url = new URL(`${config.providerUrl}/v1/messages`);
  url.searchParams.set('limit', String(config.pageLimit));
  if (cursor !== null) url.searchParams.set('cursor', cursor);
  return url.toString();
};

const readPage = async (response: Response): Promise<Attempt> => {
  try {
    return { kind: 'page', page: parsePage(await response.json()) };
  } catch (error) {
    if (error instanceof ProviderFormatError) throw error;
    return { kind: 'retry', reason: 'тело ответа не дочитано', waitMs: 0 };
  }
};

const requestPage = async (config: ProviderConfig, cursor: string | null): Promise<Attempt> => {
  let response: Response;
  try {
    response = await fetch(buildUrl(config, cursor), {
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
  } catch {
    return {
      kind: 'retry',
      reason: 'соединение оборвано или истек таймаут',
      waitMs: 0,
    };
  }
  if (response.status === 429) {
    return {
      kind: 'retry',
      reason: 'ограничение частоты',
      waitMs: retryAfterMs(response.headers.get('retry-after')),
    };
  }
  if (response.status >= 500) {
    return { kind: 'retry', reason: `ответ ${response.status}`, waitMs: 0 };
  }
  if (!response.ok) throw new ProviderError(`провайдер ответил ${response.status}`);
  return readPage(response);
};

export const createProviderClient = (
  config: ProviderConfig,
  onRetry: (event: RetryEvent) => void = () => {},
): FetchPage => {
  const pacer = createPacer(config.maxRequestsPerSecond);
  return async (cursor) => {
    let lastReason = '';
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      await pacer.wait();
      const result = await requestPage(config, cursor);
      if (result.kind === 'page') return result.page;
      const delayMs = Math.max(result.waitMs, backoffMs(attempt));
      pacer.postpone(delayMs);
      lastReason = result.reason;
      onRetry({ reason: result.reason, attempt: attempt + 1, delayMs });
    }
    throw new ProviderError(`страница не получена за ${MAX_ATTEMPTS} попыток: ${lastReason}`);
  };
};

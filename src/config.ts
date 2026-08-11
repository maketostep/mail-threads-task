export type DatabaseConfig = {
  readonly databaseUrl: string;
};

export type ProviderConfig = {
  readonly providerUrl: string;
  readonly pageLimit: number;
  readonly requestTimeoutMs: number;
  readonly maxRequestsPerSecond: number;
};

export type ExportConfig = {
  readonly outputPath: string;
};

const readString = (name: string): string => {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '') {
    throw new Error(`Не задана переменная окружения ${name}`);
  }
  return value;
};

const readNumber = (name: string, fallback: number): number => {
  const raw = process.env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Переменная ${name} должна быть положительным числом, получено: ${raw}`);
  }
  return value;
};

export const loadWorkerConfig = (): DatabaseConfig & ProviderConfig => ({
  databaseUrl: readString('DATABASE_URL'),
  providerUrl: readString('PROVIDER_URL').replace(/\/+$/, ''),
  pageLimit: readNumber('PAGE_LIMIT', 200),
  requestTimeoutMs: readNumber('REQUEST_TIMEOUT_MS', 3_000),
  maxRequestsPerSecond: readNumber('MAX_REQUESTS_PER_SECOND', 9),
});

export const loadExporterConfig = (): DatabaseConfig & ExportConfig => ({
  databaseUrl: readString('DATABASE_URL'),
  outputPath: readString('OUTPUT_PATH'),
});

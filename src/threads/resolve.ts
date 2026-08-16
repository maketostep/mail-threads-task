import { add, createDsu, find, union, type Dsu } from './dsu.js';
import { linksOf, resolveParent, type MessageLinks } from './links.js';

export type ThreadAssignment = {
  readonly externalId: string;
  readonly threadKey: string;
  readonly parentId: string | null;
};

export type ReadLinks = (after: string | null, limit: number) => Promise<readonly MessageLinks[]>;

export type ResolveDeps = {
  readonly readLinks: ReadLinks;
  readonly writeAssignments: (rows: readonly ThreadAssignment[]) => Promise<void>;
  readonly batchSize?: number;
};

export type ResolveStats = {
  readonly messages: number;
  readonly threads: number;
};

const DEFAULT_BATCH = 10_000;

// идем пачками по external_id, всю таблицу в память тянуть нельзя
const scan = async (
  read: ReadLinks,
  batchSize: number,
  handle: (batch: readonly MessageLinks[]) => Promise<void>,
): Promise<void> => {
  let after: string | null = null;
  for (;;) {
    const batch = await read(after, batchSize);
    const last = batch.at(-1);
    if (last === undefined) return;
    await handle(batch);
    after = last.externalId;
  }
};

// проход 1: что реально есть в ленте
const collectPresent = async (read: ReadLinks, batchSize: number): Promise<Set<string>> => {
  const present = new Set<string>();
  await scan(read, batchSize, async (batch) => {
    for (const message of batch) present.add(message.externalId);
  });
  return present;
};

// проход 2: компоненты. юнионим только по письмам из ленты.
// ссылка на письмо которого нет разговоры не связывает, иначе они склеиваются через общего
// отсутствующего предка
const buildComponents = async (
  read: ReadLinks,
  batchSize: number,
  present: ReadonlySet<string>,
): Promise<Dsu> => {
  const dsu = createDsu();
  await scan(read, batchSize, async (batch) => {
    for (const message of batch) {
      add(dsu, message.externalId);
      for (const link of linksOf(message)) {
        if (present.has(link)) union(dsu, message.externalId, link);
      }
    }
  });
  return dsu;
};

const threadKeyOf = (dsu: Dsu, keys: Map<string, string>, externalId: string): string => {
  const root = find(dsu, externalId);
  const known = keys.get(root);
  if (known !== undefined) return known;
  const key = `t-${keys.size + 1}`;
  keys.set(root, key);
  return key;
};

// проход 3: раздаем thread_key и parent_id.
// почему в три прохода: ответ приходит раньше своего письма, поэтому пока лента не прочитана
// целиком, неизвестно какие ссылки ведут на существующие письма
export const resolveThreads = async (deps: ResolveDeps): Promise<ResolveStats> => {
  const batchSize = deps.batchSize ?? DEFAULT_BATCH;
  const present = await collectPresent(deps.readLinks, batchSize);
  const dsu = await buildComponents(deps.readLinks, batchSize, present);
  const keys = new Map<string, string>();
  const exists = (id: string): boolean => present.has(id);

  await scan(deps.readLinks, batchSize, async (batch) => {
    await deps.writeAssignments(
      batch.map((message) => ({
        externalId: message.externalId,
        threadKey: threadKeyOf(dsu, keys, message.externalId),
        parentId: resolveParent(message, exists),
      })),
    );
  });

  return { messages: present.size, threads: keys.size };
};

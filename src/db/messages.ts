import type { MailMessage } from '../provider/types.js';
import type { MessageLinks } from '../threads/links.js';
import type { ThreadAssignment } from '../threads/resolve.js';
import type { Db, DbClient } from './pool.js';

const INSERT_MESSAGES = `
  insert into messages (external_id, subject, sender, recipients, sent_at, in_reply_to, refs)
  select m.external_id, m.subject, m.sender, m.recipients, m.sent_at, m.in_reply_to, m.refs
  from jsonb_to_recordset($1::jsonb) as m(
      external_id text,
      subject     text,
      sender      text,
      recipients  text[],
      sent_at     timestamptz,
      in_reply_to text,
      refs        text[]
  )
  on conflict (external_id) do nothing
`;

const SELECT_LINKS = `
  select external_id, in_reply_to, refs
  from messages
  where $1::text is null or external_id > $1
  order by external_id
  limit $2
`;

const UPDATE_THREADS = `
  update messages as m
  set thread_key = a.thread_key, parent_id = a.parent_id
  from jsonb_to_recordset($1::jsonb) as a(external_id text, thread_key text, parent_id text)
  where m.external_id = a.external_id
`;

const SELECT_EXPORT = `
  select external_id, thread_key, parent_id, sent_at, subject
  from messages
  where $1::text is null or external_id > $1
  order by external_id
  limit $2
`;

export type ExportRow = {
  readonly externalId: string;
  readonly threadKey: string;
  readonly parentId: string | null;
  readonly sentAt: Date;
  readonly subject: string;
};

const toRecordset = (messages: readonly MailMessage[]): string =>
  JSON.stringify(
    messages.map((message) => ({
      external_id: message.externalId,
      subject: message.subject,
      sender: message.sender,
      recipients: message.recipients,
      sent_at: message.sentAt.toISOString(),
      in_reply_to: message.inReplyTo,
      refs: message.references,
    })),
  );

// возвращает сколько реально вставили, дубли провайдера сюда не считаются
export const insertMessages = async (
  client: DbClient,
  messages: readonly MailMessage[],
): Promise<number> => {
  if (messages.length === 0) return 0;
  const { rowCount } = await client.query(INSERT_MESSAGES, [toRecordset(messages)]);
  return rowCount ?? 0;
};

export const readLinks = async (
  client: DbClient,
  after: string | null,
  limit: number,
): Promise<readonly MessageLinks[]> => {
  const { rows } = await client.query<{
    external_id: string;
    in_reply_to: string | null;
    refs: string[];
  }>(SELECT_LINKS, [after, limit]);
  return rows.map((row) => ({
    externalId: row.external_id,
    inReplyTo: row.in_reply_to,
    references: row.refs,
  }));
};

export const writeAssignments = async (
  client: DbClient,
  rows: readonly ThreadAssignment[],
): Promise<void> => {
  if (rows.length === 0) return;
  const payload = JSON.stringify(
    rows.map((row) => ({
      external_id: row.externalId,
      thread_key: row.threadKey,
      parent_id: row.parentId,
    })),
  );
  await client.query(UPDATE_THREADS, [payload]);
};

export const readExportRows = async (
  pool: Db,
  after: string | null,
  limit: number,
): Promise<readonly ExportRow[]> => {
  const { rows } = await pool.query<{
    external_id: string;
    thread_key: string | null;
    parent_id: string | null;
    sent_at: Date;
    subject: string;
  }>(SELECT_EXPORT, [after, limit]);
  return rows.map((row) => ({
    externalId: row.external_id,
    threadKey: row.thread_key ?? '',
    parentId: row.parent_id,
    sentAt: row.sent_at,
    subject: row.subject,
  }));
};

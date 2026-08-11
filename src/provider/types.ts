export type MailMessage = {
  readonly externalId: string;
  readonly subject: string;
  readonly sender: string;
  readonly recipients: readonly string[];
  readonly sentAt: Date;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
};

export type FeedPage = {
  readonly items: readonly MailMessage[];
  readonly nextCursor: string | null;
};

// форматЕррор для ошибки форматов (НЕ ДЛЯ СЕТЕВЫХ ОШИБОК)
export class ProviderFormatError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown, field: string): string => {
  if (typeof value !== 'string') {
    throw new ProviderFormatError(
      `поле ${field} должно быть строкой, получено: ${JSON.stringify(value)}`,
    );
  }
  return value;
};

const asOptionalString = (value: unknown, field: string): string | null =>
  value === undefined || value === null ? null : asString(value, field);

const asStringArray = (value: unknown, field: string): readonly string[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new ProviderFormatError(`поле ${field} должно быть массивом`);
  }
  return value.map((item, index) => asString(item, `${field}[${index}]`));
};

const parseDate = (value: unknown, field: string): Date => {
  const date = new Date(asString(value, field));
  if (Number.isNaN(date.getTime())) {
    throw new ProviderFormatError(`поле ${field} не разбирается как дата: ${String(value)}`);
  }
  return date;
};

const parseMessage = (raw: unknown): MailMessage => {
  if (!isRecord(raw)) throw new ProviderFormatError('элемент items не является объектом');
  return {
    externalId: asString(raw['message_id'], 'message_id'),
    subject: asString(raw['subject'], 'subject'),
    sender: asString(raw['from'], 'from'),
    recipients: asStringArray(raw['to'], 'to'),
    sentAt: parseDate(raw['sent_at'], 'sent_at'),
    inReplyTo: asOptionalString(raw['in_reply_to'], 'in_reply_to'),
    references: asStringArray(raw['references'], 'references'),
  };
};

export const parsePage = (body: unknown): FeedPage => {
  if (!isRecord(body)) throw new ProviderFormatError('ответ не является объектом');
  const items = body['items'];
  if (!Array.isArray(items))
    throw new ProviderFormatError('поле items отсутствует или не является массивом');
  return {
    items: items.map(parseMessage),
    nextCursor: asOptionalString(body['next_cursor'], 'next_cursor'),
  };
};

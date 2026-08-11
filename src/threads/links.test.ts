import { describe, expect, it } from 'vitest';
import { resolveParent, type MessageLinks } from './links.js';

const message = (
  parts: Partial<MessageLinks> & Pick<MessageLinks, 'externalId'>,
): MessageLinks => ({
  inReplyTo: null,
  references: [],
  ...parts,
});

const feed = (...ids: readonly string[]) => {
  const present = new Set(ids);
  return (id: string): boolean => present.has(id);
};

describe('resolveParent', () => {
  it('берет in_reply_to, потому что обход идет с конца списка ссылок', () => {
    const reply = message({ externalId: '<c>', references: ['<a>'], inReplyTo: '<b>' });
    expect(resolveParent(reply, feed('<a>', '<b>', '<c>'))).toBe('<b>');
  });

  it('без in_reply_to берет последний элемент references', () => {
    const reply = message({ externalId: '<c>', references: ['<a>', '<b>'] });
    expect(resolveParent(reply, feed('<a>', '<b>', '<c>'))).toBe('<b>');
  });

  it('пропускает ссылки на письма, которых нет в ленте, и берет ближайшего сохранившегося предка', () => {
    const reply = message({ externalId: '<d>', references: ['<a>', '<b>'], inReplyTo: '<c>' });
    expect(resolveParent(reply, feed('<a>', '<d>'))).toBe('<a>');
  });

  it('возвращает null, когда ни одна ссылка не ведет на письмо из ленты', () => {
    const reply = message({ externalId: '<d>', references: ['<a>'], inReplyTo: '<c>' });
    expect(resolveParent(reply, feed('<d>'))).toBeNull();
  });

  it('не делает письмо родителем самого себя', () => {
    const reply = message({ externalId: '<a>', references: ['<a>'], inReplyTo: '<a>' });
    expect(resolveParent(reply, feed('<a>'))).toBeNull();
  });
});

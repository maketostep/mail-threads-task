export type MessageLinks = {
  readonly externalId: string;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
};

// порядок как в задании: сначала references, потом in_reply_to. себя выкидываем
export const linksOf = (message: MessageLinks): readonly string[] => {
  const all =
    message.inReplyTo === null ? message.references : [...message.references, message.inReplyTo];
  return all.filter((link) => link !== message.externalId);
};

// идем с конца, берем первую ссылку на письмо которое есть в ленте.
// если оригинального родителя в ленте нет - берем ближайшего живого предка, а не пустоту
export const resolveParent = (
  message: MessageLinks,
  exists: (id: string) => boolean,
): string | null => {
  const links = linksOf(message);
  for (let index = links.length - 1; index >= 0; index--) {
    const candidate = links[index];
    if (candidate !== undefined && exists(candidate)) return candidate;
  }
  return null;
};

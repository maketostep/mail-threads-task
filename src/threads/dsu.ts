// юнион-финд. мапы мутабельные, на 150к писем копировать структуру на каждом union это смерть
export type Dsu = {
  readonly parent: Map<string, string>;
  readonly size: Map<string, number>;
};

export const createDsu = (): Dsu => ({ parent: new Map(), size: new Map() });

export const add = (dsu: Dsu, id: string): void => {
  if (dsu.parent.has(id)) return;
  dsu.parent.set(id, id);
  dsu.size.set(id, 1);
};

// без рекурсии (цепочки длинные, стек не резиновый) + сжимаем путь
export const find = (dsu: Dsu, id: string): string => {
  add(dsu, id);
  let root = id;
  for (;;) {
    const next = dsu.parent.get(root);
    if (next === undefined || next === root) break;
    root = next;
  }
  let current = id;
  for (;;) {
    const next = dsu.parent.get(current);
    if (next === undefined || next === current) break;
    dsu.parent.set(current, root);
    current = next;
  }
  return root;
};

// мелкое дерево вешаем на большое, иначе глубина растет линейно
export const union = (dsu: Dsu, left: string, right: string): void => {
  const a = find(dsu, left);
  const b = find(dsu, right);
  if (a === b) return;
  const sizeA = dsu.size.get(a) ?? 1;
  const sizeB = dsu.size.get(b) ?? 1;
  const [root, attached] = sizeA >= sizeB ? [a, b] : [b, a];
  dsu.parent.set(attached, root);
  dsu.size.set(root, sizeA + sizeB);
  dsu.size.delete(attached);
};

const stamp = (): string => new Date().toISOString().slice(11, 23);

export const info = (message: string): void => {
  console.log(`${stamp()} ${message}`);
};

export const failure = (message: string, error: unknown): void => {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`${stamp()} ${message}: ${reason}`);
};

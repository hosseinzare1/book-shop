/** One JSON line per event, with the fields every BookShop service uses (CLAUDE.md, Logging). */
export function log(level: 'info' | 'warn' | 'error', msg: string, fields: Record<string, unknown> = {}): void {
  process.stdout.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, service: 'web', msg, ...fields })}\n`,
  );
}

export function errorFields(error: unknown): { err: { type: string; message: string } } {
  const e = error instanceof Error ? error : new Error(String(error));
  return { err: { type: e.name, message: e.message } };
}

/**
 * Drizzle wraps a failed query in an error whose message repeats the SQL and every value
 * sent with it — a name, an email, a password hash. This is the database's own error from
 * inside it, which is what may be logged and what carries the code to act on.
 */
export function unwrapDatabaseError(error: unknown): unknown {
  return error instanceof Error && 'params' in error && error.cause ? error.cause : error;
}

/** The violated constraint's name when `error` is a Postgres unique violation (23505). */
export function uniqueViolationOn(error: unknown): string | null {
  const source = unwrapDatabaseError(error);
  if (typeof source !== 'object' || source === null) return null;
  const { code, constraint } = source as { code?: unknown; constraint?: unknown };
  return code === '23505' && typeof constraint === 'string' ? constraint : null;
}

/**
 * Whether `error` is a Postgres foreign-key violation (23503): a delete still referenced by
 * another row. The service checks first so the admin gets a reason; this catches the race.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  const source = unwrapDatabaseError(error);
  return typeof source === 'object' && source !== null && (source as { code?: unknown }).code === '23503';
}

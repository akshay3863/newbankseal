import { DrizzleQueryError } from 'drizzle-orm/errors';
import { afterEach, expect, it, vi } from 'vitest';
import { logger } from './logger';

afterEach(() => vi.restoreAllMocks());

it("logs a failed query's cause, never the values it was sent", () => {
  const output = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const cause = new Error('duplicate key value violates unique constraint "users_email_key"');
  logger.error('auth.register_failed', {
    error: new DrizzleQueryError('insert into "users" …', ['asha@example.com', '$argon2id$v=19$secret'], cause),
  });

  const line = String(output.mock.calls[0]?.[0]);
  expect(line).toContain('duplicate key value');
  expect(line).not.toContain('asha@example.com');
  expect(line).not.toContain('argon2id');
});

import { describe, expect, it } from 'vitest';
import { isSafeRedirectPath, passwordContainsEmail } from './auth';

describe('isSafeRedirectPath', () => {
  it('accepts paths on this site', () => {
    for (const path of ['/', '/dashboard', '/listings/flat-in-pune-001', '/explore?city=pune&page=2']) {
      expect(isSafeRedirectPath(path), path).toBe(true);
    }
  });

  it('rejects anything that could leave it', () => {
    for (const path of ['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example', 'javascript:alert(1)', '']) {
      expect(isSafeRedirectPath(path), path).toBe(false);
    }
  });
});

it('passwordContainsEmail ignores case and very short names', () => {
  expect(passwordContainsEmail('my-Priya-password', 'priya@example.com')).toBe(true);
  expect(passwordContainsEmail('anything with jo in it', 'jo@example.com')).toBe(false);
});

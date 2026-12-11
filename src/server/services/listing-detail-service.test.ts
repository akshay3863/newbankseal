import { describe, expect, it } from 'vitest';
import type { Role } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { siteConfig } from '@/lib/site-config';
import { canViewProtectedDetails } from './listing-detail-service';

/** Only the role is read; the rest of the session is irrelevant to this rule. */
function sessionAs(role: Role): SessionContext {
  return { user: { role } } as SessionContext;
}

describe('canViewProtectedDetails', () => {
  it('never shows the protected fields to a signed-out visitor', () => {
    expect(canViewProtectedDetails(null)).toBe(false);
  });

  it('shows them to any signed-in user while paid plans are off', () => {
    expect(siteConfig.paidPlans).toBe(false);
    expect(canViewProtectedDetails(sessionAs('buyer'))).toBe(true);
    expect(canViewProtectedDetails(sessionAs('admin'))).toBe(true);
  });

  it('takes them back from ordinary users once paid plans go on sale', () => {
    // `as const` makes it read-only to the compiler only; the object is not frozen.
    const config = siteConfig as { paidPlans: boolean };
    const original = config.paidPlans;
    config.paidPlans = true;
    try {
      expect(canViewProtectedDetails(sessionAs('buyer'))).toBe(false);
      expect(canViewProtectedDetails(sessionAs('admin'))).toBe(true);
    } finally {
      config.paidPlans = original;
    }
  });
});

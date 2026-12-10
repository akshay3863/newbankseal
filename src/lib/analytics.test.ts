import { describe, expect, it } from 'vitest';
import { cleanAnalyticsParams, isAnalyticsEvent, sanitizeAnalyticsValue } from './analytics';

describe('analytics values', () => {
  it('never send anything shaped like an email or a phone number', () => {
    expect(sanitizeAnalyticsValue('Priya Shah priya@example.com')).toBe('(redacted)');
    expect(sanitizeAnalyticsValue('Call 98200 12345')).toBe('(redacted)');
    expect(sanitizeAnalyticsValue('+91-22-4000-1234')).toBe('(redacted)');
  });

  it('keep ordinary labels, collapsing whitespace and capping the length', () => {
    expect(sanitizeAnalyticsValue('  Save\n  3 BHK flat, reserve ₹45,00,000 ')).toBe('Save 3 BHK flat, reserve ₹45,00,000');
    expect(sanitizeAnalyticsValue('x'.repeat(200))).toHaveLength(80);
    expect(sanitizeAnalyticsValue('   ')).toBeNull();
  });

  it('drop parameters that are not on the list', () => {
    expect(cleanAnalyticsParams({ listing: 'flat-in-pune', email: 'a@b.c', name: 'Priya', method: undefined })).toEqual({ listing: 'flat-in-pune' });
  });

  it('accept only listed events', () => {
    expect(isAnalyticsEvent('share')).toBe(true);
    expect(isAnalyticsEvent('purchase')).toBe(false);
    expect(isAnalyticsEvent(undefined)).toBe(false);
  });
});

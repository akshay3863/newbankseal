import { describe, expect, it } from 'vitest';
import {
  createAdminListingSchema,
  createAuctionEventSchema,
  istInputToUtc,
  noticeUrlSchema,
  toIstInputValue,
  updateAdminListingSchema,
} from './admin-listing';

describe('IST wall clock (ADR D6)', () => {
  it('reads form input as India time and stores UTC', () => {
    expect(istInputToUtc('2026-12-15T11:00')?.toISOString()).toBe('2026-12-15T05:30:00.000Z');
    // Just after midnight in India is still the previous day in UTC.
    expect(istInputToUtc('2026-12-15T00:15')?.toISOString()).toBe('2026-12-14T18:45:00.000Z');
  });

  it('round-trips through the form value', () => {
    expect(toIstInputValue('2026-12-14T18:45:00.000Z')).toBe('2026-12-15T00:15');
    expect(toIstInputValue(istInputToUtc('2027-03-01T09:05'))).toBe('2027-03-01T09:05');
    expect(toIstInputValue(null)).toBe('');
  });

  it('rejects impossible dates instead of rolling them over', () => {
    for (const value of ['2026-02-30T10:00', '2026-13-01T10:00', '2026-12-15T24:00', '2026-12-15 11:00', '15/12/2026']) {
      expect(istInputToUtc(value), value).toBeNull();
    }
  });
});

describe('notice URL (ADR D9)', () => {
  it('accepts https only, without credentials', () => {
    expect(noticeUrlSchema.safeParse('https://bank.example/notice.pdf').success).toBe(true);
    for (const value of ['http://bank.example/n.pdf', 'javascript:alert(1)', 'https://user:pass@bank.example/n']) {
      expect(noticeUrlSchema.safeParse(value).success, value).toBe(false);
    }
  });
});

describe('listing input', () => {
  const base = {
    title: '2 BHK Flat in Kothrud',
    assetType: 'residential',
    bankId: '10000000-0000-4000-8000-000000000001',
    cityId: '20000000-0000-4000-8000-000000000001',
  };

  it('fills defaults and turns blank text into null', () => {
    const parsed = createAdminListingSchema.parse({ ...base, locality: '  ', pincode: '' });
    expect(parsed).toMatchObject({ saleType: 'sarfaesi', possessionType: 'physical', isFeatured: false, locality: null, pincode: null });
  });

  it('refuses unknown fields, a lone area unit and status in the body', () => {
    expect(createAdminListingSchema.safeParse({ ...base, status: 'published' }).success).toBe(false);
    expect(createAdminListingSchema.safeParse({ ...base, areaUnit: 'sqft' }).success).toBe(false);
    expect(createAdminListingSchema.safeParse({ ...base, areaValue: 12.3456, areaUnit: 'sqft' }).success).toBe(false);
  });

  it('needs something to update besides the concurrency token', () => {
    expect(updateAdminListingSchema.safeParse({ expectedUpdatedAt: '2026-12-03T10:00:00.000Z' }).success).toBe(false);
    expect(updateAdminListingSchema.safeParse({ slug: 'bad--slug' }).success).toBe(false);
  });
});

describe('auction input', () => {
  const base = { reservePriceInr: 5_000_000, emdAmountInr: 500_000 };

  it('converts times and defaults the optional fields to null', () => {
    const parsed = createAuctionEventSchema.parse({ ...base, startsAt: '2026-12-20T11:00' });
    expect(parsed.startsAt?.toISOString()).toBe('2026-12-20T05:30:00.000Z');
    expect(parsed).toMatchObject({ endsAt: null, noticeUrl: null, bidIncrementInr: null });
  });

  it('checks the terms against each other', () => {
    const issues = (input: object) => {
      const result = createAuctionEventSchema.safeParse({ ...base, ...input });
      return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
    };
    expect(createAuctionEventSchema.safeParse({ emdAmountInr: 1 }).error?.issues[0]?.message).toBe('Enter an amount in rupees');
    expect(issues({ emdAmountInr: 6_000_000 })).toEqual(['emdAmountInr']);
    expect(issues({ endsAt: '2026-12-20T11:00' })).toEqual(['startsAt']);
    expect(issues({ startsAt: '2026-12-20T11:00', endsAt: '2026-12-20T11:00' })).toEqual(['endsAt']);
    expect(issues({ startsAt: '2026-12-20T11:00', emdDeadlineAt: '2026-12-21T11:00' })).toEqual(['emdDeadlineAt']);
    expect(issues({ reservePriceInr: 5_000_000.5 })).toEqual(['reservePriceInr']);
  });
});

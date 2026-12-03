import { afterEach, describe, expect, it, vi } from 'vitest';
import { LISTING_IMAGE_POLICY } from '@/domain/media';

vi.hoisted(() => {
  process.env.SESSION_SECRET = 's'.repeat(40);
  process.env.CSRF_SECRET = 'c'.repeat(40);
  process.env.APP_URL = 'http://localhost:3000';
  process.env.CLOUDINARY_URL = 'cloudinary://key:abcd@demo';
});
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

const { signListingUpload, signParams, verifyListingAsset } = await import('./cloudinary');

const asset = { public_id: 'bank-seal/listings/x/1', secure_url: 'https://res.cloudinary.com/demo/1.jpg', format: 'jpg', bytes: 1000, width: 10, height: 10 };
const answerWith = (body: object) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(body));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

it("signs the way Cloudinary's documentation does", () => {
  const params = { timestamp: '1315060510', public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' };
  expect(signParams(params, 'abcd')).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
});

it("signs a new file in the listing's own folder, without revealing the secret", () => {
  const signed = signListingUpload('listing-1');
  expect(signed.fields.public_id).toMatch(new RegExp(`^${LISTING_IMAGE_POLICY.folder}/listing-1/[0-9a-f-]{36}$`));
  expect(JSON.stringify(signed)).not.toContain('abcd');
});

describe('verifying an upload', () => {
  it("takes the details from Cloudinary's answer", async () => {
    answerWith(asset);
    expect(await verifyListingAsset(asset.public_id)).toEqual({ publicId: asset.public_id, secureUrl: asset.secure_url, width: 10, height: 10 });
  });

  it('deletes a file that is too large or the wrong type', async () => {
    for (const bad of [{ bytes: LISTING_IMAGE_POLICY.maxBytes + 1 }, { format: 'svg' }]) {
      const fetchMock = answerWith({ ...asset, ...bad });
      await expect(verifyListingAsset(asset.public_id)).rejects.toMatchObject({ status: 422 });
      expect(fetchMock.mock.calls[1]?.[0]).toMatch(/image\/destroy$/);
    }
  });
});

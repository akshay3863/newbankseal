import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const PROJECT = 'banksealproperty-test';

vi.mock('@/lib/env', () => ({
  firebaseWebConfig: () => ({ apiKey: 'key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: 'app' }),
}));

const { verifyFirebaseIdToken } = await import('./firebase-token');

let keys: JWTVerifyGetKey;
let sign: (claims: Record<string, unknown>, options?: { issuer?: string; audience?: string; expiresIn?: string }) => Promise<string>;
let foreign: CryptoKey;

const NOW = new Date('2026-12-11T10:00:00Z');
const nowSeconds = Math.floor(NOW.getTime() / 1000);

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  foreign = (await generateKeyPair('RS256')).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }] });
  sign = (claims, options = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setSubject('firebase-uid')
      .setIssuer(options.issuer ?? `https://securetoken.google.com/${PROJECT}`)
      .setAudience(options.audience ?? PROJECT)
      .setIssuedAt(nowSeconds - 60)
      .setExpirationTime(nowSeconds + 3000)
      .sign(pair.privateKey);
});

const phoneClaims = { auth_time: nowSeconds - 60, phone_number: '+919876543210', firebase: { sign_in_provider: 'phone' } };

describe('verifyFirebaseIdToken', () => {
  it('reads the identity from a genuine, fresh token', async () => {
    const identity = await verifyFirebaseIdToken(await sign(phoneClaims), NOW, keys);
    expect(identity).toMatchObject({ uid: 'firebase-uid', provider: 'phone', phoneNumber: '+919876543210' });
  });

  it('lower-cases a Google address and keeps whether Google verified it', async () => {
    const token = await sign({
      auth_time: nowSeconds - 30,
      email: 'Asha.Rao@Gmail.com',
      email_verified: true,
      name: 'Asha Rao',
      firebase: { sign_in_provider: 'google.com' },
    });
    expect(await verifyFirebaseIdToken(token, NOW, keys)).toMatchObject({
      provider: 'google.com',
      email: 'asha.rao@gmail.com',
      emailVerified: true,
      name: 'Asha Rao',
    });
  });

  it.each([
    ['another Firebase project', () => sign(phoneClaims, { audience: 'someone-else' })],
    ['another issuer', () => sign(phoneClaims, { issuer: 'https://securetoken.google.com/someone-else' })],
    ['a sign-in older than ten minutes', () => sign({ ...phoneClaims, auth_time: nowSeconds - 11 * 60 })],
    ['no sign-in time at all', () => sign({ ...phoneClaims, auth_time: undefined })],
  ])('refuses a token from %s', async (_, make) => {
    await expect(verifyFirebaseIdToken(await make(), NOW, keys)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('refuses a token signed with any other key', async () => {
    const forged = await new SignJWT(phoneClaims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setSubject('firebase-uid')
      .setIssuer(`https://securetoken.google.com/${PROJECT}`)
      .setAudience(PROJECT)
      .setIssuedAt(nowSeconds - 60)
      .setExpirationTime(nowSeconds + 3000)
      .sign(foreign);
    await expect(verifyFirebaseIdToken(forged, NOW, keys)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('refuses an unsigned token', async () => {
    const [, body] = (await sign(phoneClaims)).split('.');
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${body}.`;
    await expect(verifyFirebaseIdToken(unsigned, NOW, keys)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

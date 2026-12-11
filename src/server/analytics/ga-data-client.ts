import 'server-only';

import { createSign } from 'node:crypto';
import type { AnalyticsDataConfig } from '@/lib/env';

/**
 * A minimal client for the GA4 Data API, signed in as a service account.
 *
 * Hand-written rather than `@google-analytics/data`: that package brings gRPC and
 * protobuf runtimes for the two REST calls the admin page makes. The service account
 * needs only the Viewer role on the property, and the token asks only for the read-only
 * scope, so a leaked token could read reports and nothing else.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://analyticsdata.googleapis.com/v1beta';
const ADMIN_API = 'https://analyticsadmin.googleapis.com/v1beta';
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const REQUEST_TIMEOUT_MS = 10_000;

export interface ReportRequest {
  dateRanges?: Array<{ startDate: string; endDate: string }>;
  dimensions?: Array<{ name: string }>;
  metrics: Array<{ name: string }>;
  dimensionFilter?: unknown;
  orderBys?: unknown[];
  limit?: number;
}

export interface ReportRow {
  dimensions: string[];
  metrics: number[];
}

/** A request GA refused as malformed: in practice, a custom dimension not yet registered. */
export class ReportDefinitionError extends Error {
  constructor(status: number) {
    super(`GA Data API rejected the report definition (${status})`);
    this.name = 'ReportDefinitionError';
  }
}

let cachedToken: { value: string; expiresAt: number; clientEmail: string } | null = null;

async function getAccessToken(config: AnalyticsDataConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  // A minute's margin, so a token never expires between being read and being used.
  if (cachedToken && cachedToken.clientEmail === config.clientEmail && cachedToken.expiresAt - 60 > now) {
    return cachedToken.value;
  }

  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: config.clientEmail,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey).toString('base64url');

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  // Google's error body can echo the service account; only the status is kept.
  if (!response.ok) throw new Error(`Google token exchange failed (${response.status})`);
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error('Google token exchange returned no token');

  cachedToken = { value: body.access_token, expiresAt: now + (body.expires_in ?? 3600), clientEmail: config.clientEmail };
  return body.access_token;
}

/**
 * Why the property could not be found from the measurement id, in words the admin can act
 * on. Shown on the analytics page instead of the report.
 */
export class PropertyLookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PropertyLookupError';
  }
}

/** Measurement id → property id. Stable for the life of a stream, so kept until restart. */
const resolvedProperties = new Map<string, string>();

async function adminGet<T>(token: string, path: string): Promise<T> {
  const response = await fetch(`${ADMIN_API}/${path}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 403) {
    throw new PropertyLookupError(
      'Google refused to list the Analytics properties. Enable the "Google Analytics Admin API" in the same Google Cloud project as the service account, or set GA_PROPERTY_ID.',
    );
  }
  if (!response.ok) throw new Error(`GA Admin API ${path.split('/')[0]} failed (${response.status})`);
  return (await response.json()) as T;
}

/**
 * The numeric property to report on: `GA_PROPERTY_ID` if set, otherwise the property
 * whose web stream has the site's measurement id. The service account sees only the
 * properties it was added to, so this lists those and checks each one's streams.
 */
export async function resolvePropertyId(config: AnalyticsDataConfig): Promise<string> {
  if (config.propertyId) return config.propertyId;
  const measurementId = config.measurementId;
  if (!measurementId) throw new PropertyLookupError('Set NEXT_PUBLIC_GA_MEASUREMENT_ID or GA_PROPERTY_ID.');
  const known = resolvedProperties.get(measurementId);
  if (known) return known;

  const token = await getAccessToken(config);
  const properties: string[] = [];
  let pageToken = '';
  do {
    const page = await adminGet<{
      accountSummaries?: Array<{ propertySummaries?: Array<{ property?: string }> }>;
      nextPageToken?: string;
    }>(token, `accountSummaries?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
    for (const account of page.accountSummaries ?? []) {
      for (const summary of account.propertySummaries ?? []) if (summary.property) properties.push(summary.property);
    }
    pageToken = page.nextPageToken ?? '';
  } while (pageToken && properties.length < 1000);

  if (properties.length === 0) {
    throw new PropertyLookupError(
      `The service account ${config.clientEmail} has not been added to any Analytics property. In Google Analytics, Admin → Property access management, add it as a Viewer.`,
    );
  }

  for (const property of properties) {
    const streams = await adminGet<{ dataStreams?: Array<{ webStreamData?: { measurementId?: string } }> }>(
      token,
      `${property}/dataStreams?pageSize=50`,
    );
    if (streams.dataStreams?.some((stream) => stream.webStreamData?.measurementId === measurementId)) {
      const id = property.replace(/^properties\//, '');
      resolvedProperties.set(measurementId, id);
      return id;
    }
  }
  throw new PropertyLookupError(
    `None of the properties the service account can see has the stream ${measurementId}. Add ${config.clientEmail} as a Viewer on the property that stream belongs to.`,
  );
}

async function call(config: AnalyticsDataConfig, method: 'runReport' | 'runRealtimeReport', request: ReportRequest): Promise<ReportRow[]> {
  const [token, propertyId] = await Promise.all([getAccessToken(config), resolvePropertyId(config)]);
  const response = await fetch(`${API}/properties/${propertyId}:${method}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(request),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 400) throw new ReportDefinitionError(response.status);
  if (!response.ok) throw new Error(`GA Data API ${method} failed (${response.status})`);

  const body = (await response.json()) as {
    rows?: Array<{ dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }>;
  };
  return (body.rows ?? []).map((row) => ({
    dimensions: (row.dimensionValues ?? []).map((cell) => cell.value ?? ''),
    metrics: (row.metricValues ?? []).map((cell) => Number(cell.value ?? 0) || 0),
  }));
}

export function runReport(config: AnalyticsDataConfig, request: ReportRequest): Promise<ReportRow[]> {
  return call(config, 'runReport', request);
}

/** The last 30 minutes. Takes no date range. */
export function runRealtimeReport(config: AnalyticsDataConfig, request: Omit<ReportRequest, 'dateRanges'>): Promise<ReportRow[]> {
  return call(config, 'runRealtimeReport', request);
}

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@/test/db';

const MIGRATIONS = fileURLToPath(new URL('./migrations', import.meta.url));

describe('migrations', () => {
  it('apply cleanly to an empty database', async () => {
    const db = await createTestDb();
    const result = await db.$client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by 1",
    );
    const tables = result.rows.map((row) => row.table_name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'listings',
        'auctions',
        'saved_searches',
        'notification_preferences',
        'notification_deliveries',
        'email_suppressions',
        'listing_slug_redirects',
        'watchlist_items',
      ]),
    );
  }, 30_000);

  describe('0004 on existing data', () => {
    // A copy of the migration folder that stops at 0003, to stand up the pre-02 schema.
    const partial = mkdtempSync(join(tmpdir(), 'bankseal-migrations-'));
    afterAll(() => rmSync(partial, { recursive: true, force: true }));

    async function databaseAt0003() {
      cpSync(MIGRATIONS, partial, { recursive: true });
      const journalPath = join(partial, 'meta/_journal.json');
      const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> };
      journal.entries = journal.entries.filter((entry) => entry.tag < '0004');
      writeFileSync(journalPath, JSON.stringify(journal));

      const client = new PGlite();
      const db = drizzle(client);
      await migrate(db, { migrationsFolder: partial });
      return { client, db };
    }

    it('maps every old status and backfills one auction per listing', async () => {
      const { client, db } = await databaseAt0003();

      await client.exec(`
        insert into banks (id, slug, name) values ('00000000-0000-4000-8000-000000000001', 'sbi', 'State Bank of India');
        insert into cities (id, slug, name, state) values ('00000000-0000-4000-8000-000000000002', 'pune', 'Pune', 'Maharashtra');
      `);

      const legacy = ['draft', 'pending_review', 'published', 'auction_live', 'sold', 'withdrawn', 'expired'];
      for (const [index, status] of legacy.entries()) {
        await client.query(
          `insert into listings (reference_no, slug, title, asset_type, status, bank_id, city_id,
             reserve_price_paise, emd_amount_paise, auction_starts_at, auction_ends_at, is_reauction)
           values ($1, $2, $3, 'residential', $4, '00000000-0000-4000-8000-000000000001',
             '00000000-0000-4000-8000-000000000002', $5, 100000, '2026-12-10T05:30:00Z', '2026-12-10T09:30:00Z', $6)`,
          [`REF-${index}`, `listing-${status}`, `Listing ${status}`, status, String(1_000_000 * (index + 1)), status === 'expired'],
        );
      }

      await migrate(db, { migrationsFolder: MIGRATIONS });

      const statuses = await client.query<{ slug: string; status: string }>('select slug, status::text from listings order by slug');
      expect(Object.fromEntries(statuses.rows.map((row) => [row.slug, row.status]))).toEqual({
        'listing-auction_live': 'published',
        'listing-draft': 'draft',
        'listing-expired': 'published',
        'listing-pending_review': 'draft',
        'listing-published': 'published',
        'listing-sold': 'closed',
        'listing-withdrawn': 'cancelled',
      });

      const events = await client.query<{
        slug: string;
        reserve: string;
        starts_at: Date;
        cancelled: boolean;
        is_reauction: boolean;
      }>(`select l.slug, a.reserve_price_paise::text as reserve, a.starts_at,
                 a.cancelled_at is not null as cancelled, a.is_reauction
          from auctions a join listings l on l.id = a.listing_id order by l.slug`);

      expect(events.rows).toHaveLength(legacy.length);
      const bySlug = Object.fromEntries(events.rows.map((row) => [row.slug, row]));
      expect(bySlug['listing-published']?.reserve).toBe('3000000');
      expect(bySlug['listing-published']?.starts_at.toISOString()).toBe('2026-12-10T05:30:00.000Z');
      // Only a withdrawn listing's event is cancelled; nothing else is inferred.
      expect(events.rows.filter((row) => row.cancelled).map((row) => row.slug)).toEqual(['listing-withdrawn']);
      expect(bySlug['listing-expired']?.is_reauction).toBe(true);

      // The restored default is on the new type.
      const inserted = await client.query<{ status: string }>(
        `insert into listings (reference_no, slug, title, asset_type, bank_id, city_id)
         values ('REF-NEW', 'listing-new', 'New', 'residential', '00000000-0000-4000-8000-000000000001',
           '00000000-0000-4000-8000-000000000002') returning status::text`,
      );
      expect(inserted.rows[0]?.status).toBe('draft');
    }, 30_000);
  });
});

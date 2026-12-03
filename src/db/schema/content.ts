import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { RichNode } from '@/domain/rich-text';
import { users } from './users';

/** Written as base64, which every driver can send. Read back with `encode(…, 'base64')`. */
const bytea = customType<{ data: Buffer; driverData: string | SQL }>({
  dataType: () => 'bytea',
  toDriver: (value) => sql`decode(${value.toString('base64')}, 'base64')`,
});

/**
 * Uploaded images and PDFs for articles and jobs, and applicants' CVs.
 *
 * Kept in the database rather than on an image host because a CV is private: it is served
 * by our own route, which checks who is asking. Files are small (4 MB) and few.
 */
export const files = pgTable(
  'files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 160 }).notNull(),
    contentType: varchar('content_type', { length: 40 }).notNull(),
    size: integer('size').notNull(),
    /** CVs. Only their owner and staff who handle applications may open one. */
    isPrivate: boolean('is_private').notNull(),
    data: bytea('data').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('files_owner_idx').on(table.ownerId), index('files_created_idx').on(table.createdAt)],
);

/** Jobs at the company. Public once `published_at` is set, open until `closes_at`. */
export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 200 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    summary: varchar('summary', { length: 300 }).notNull(),
    content: jsonb('content').$type<RichNode>().notNull(),
    city: varchar('city', { length: 120 }).notNull(),
    state: varchar('state', { length: 80 }).notNull(),
    employmentType: varchar('employment_type', { length: 20 }).notNull(),
    workplace: varchar('workplace', { length: 20 }).notNull(),
    /** Yearly, in paise like all money. */
    salaryMinPaise: bigint('salary_min_paise', { mode: 'bigint' }),
    salaryMaxPaise: bigint('salary_max_paise', { mode: 'bigint' }),
    attachmentId: uuid('attachment_id').references(() => files.id, { onDelete: 'set null' }),
    seoTitle: varchar('seo_title', { length: 70 }),
    seoDescription: varchar('seo_description', { length: 170 }),
    /** Dummy data, kept out of search engines. */
    isDemo: boolean('is_demo').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    closesAt: timestamp('closes_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('jobs_slug_key').on(table.slug),
    index('jobs_published_idx').on(table.publishedAt.desc()),
    check('jobs_salary_ordered', sql`${table.salaryMaxPaise} is null or ${table.salaryMinPaise} is null or ${table.salaryMaxPaise} >= ${table.salaryMinPaise}`),
  ],
);

/** One application per person per job. Name and contact are as given when applying. */
export const jobApplications = pgTable(
  'job_applications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    email: varchar('email', { length: 320 }).notNull(),
    phone: varchar('phone', { length: 20 }).notNull(),
    message: text('message'),
    resumeId: uuid('resume_id').references(() => files.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 20 }).notNull().default('received'),
    /** For staff. Never shown to the applicant. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('job_applications_job_user_key').on(table.jobId, table.userId),
    index('job_applications_user_idx').on(table.userId),
    index('job_applications_status_idx').on(table.status, table.createdAt.desc()),
  ],
);

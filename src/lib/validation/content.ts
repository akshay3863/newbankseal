import { z } from 'zod';
import { APPLICATION_STATUS_LABEL, EMPLOYMENT_LABEL, WORKPLACE_LABEL } from '@/domain/job';
import { ARTICLE_SECTION, INDIAN_STATES } from '@/domain/listing';
import { MESSAGE_STATUS_LABEL } from '@/domain/message';
import { RICH_NODE_TYPES, toPlainText, type RichNode } from '@/domain/rich-text';
import { adminSlugSchema } from './admin-listing';
import { emailSchema, fullNameSchema, phoneSchema } from './auth';

/** Articles, jobs and job applications. */

const FILE_PATH = /^\/files\/[0-9a-f-]{36}$/;

/** Links an editor may add. Anything else, `javascript:` above all, is refused. */
const href = z
  .string()
  .trim()
  .max(1000)
  .regex(/^(https?:\/\/|mailto:|tel:|\/(?!\/))/i, 'Links must start with https://, mailto:, tel: or /');

const markSchema = z.union([
  z.object({ type: z.enum(['bold', 'italic', 'underline']) }),
  z.object({ type: z.literal('link'), attrs: z.object({ href }) }),
]);

/** Keys not named here are dropped, so nothing the editor adds reaches the page unchecked. */
const nodeSchema: z.ZodType<RichNode> = z.object({
  type: z.enum(RICH_NODE_TYPES),
  text: z.string().optional(),
  marks: z.array(markSchema).optional(),
  attrs: z
    .object({
      level: z.number().int().min(2).max(3).optional(),
      src: z.string().regex(FILE_PATH, 'Upload images with the image button').optional(),
      alt: z.string().max(200).nullable().optional(),
    })
    .optional(),
  content: z.array(z.lazy(() => nodeSchema)).optional(),
});

export const richTextSchema = nodeSchema.refine((node) => node.type === 'doc', 'Write something first');
const requiredText = richTextSchema.refine((node) => toPlainText(node).length > 0, 'Write something first');

const keys = <T extends string>(options: Record<T, unknown>) => z.enum(Object.keys(options) as [T, ...T[]]);

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .transform((value) => value || null);

/** Fields every public page has. */
const pageFields = {
  slug: adminSlugSchema.or(z.literal('')).transform((value) => value || null),
  content: requiredText,
  attachmentId: z.string().uuid().nullable(),
  seoTitle: optional(70),
  seoDescription: optional(170),
  publish: z.boolean(),
};

export const articleSchema = z
  .object({
    ...pageFields,
    kind: keys(ARTICLE_SECTION),
    title: z.string().trim().min(5, 'Use at least 5 characters').max(200),
    excerpt: z.string().trim().min(20, 'Describe the article in a sentence or two').max(400),
    // Stock photographs come only from dummy data; new covers are uploaded.
    coverImageUrl: z.string().regex(/^(\/files\/[0-9a-f-]{36}|https:\/\/images\.unsplash\.com\/.*)$/).max(500).nullable(),
  })
  .strict();

const yearlyPay = z.number().int('Use whole rupees').min(1).max(1_000_000_000).nullable();

export const jobSchema = z
  .object({
    ...pageFields,
    title: z.string().trim().min(3, 'Enter the job title').max(160),
    summary: z.string().trim().min(20, 'Describe the job in a sentence or two').max(300),
    city: z.string().trim().min(2, 'Enter a city').max(120),
    state: z.enum(INDIAN_STATES, { error: 'Choose a state' }),
    employmentType: keys(EMPLOYMENT_LABEL),
    workplace: keys(WORKPLACE_LABEL),
    salaryMinInr: yearlyPay,
    salaryMaxInr: yearlyPay,
    /** The last day to apply, in India. */
    closesOn: z.string().date('Enter a date').nullable(),
  })
  .strict()
  .refine((job) => job.salaryMinInr === null || job.salaryMaxInr === null || job.salaryMinInr <= job.salaryMaxInr, {
    message: 'The highest pay must not be below the lowest',
    path: ['salaryMaxInr'],
  });

/** The applicant's email is their account's, so it isn't asked for. */
export const applySchema = z
  .object({
    fullName: fullNameSchema,
    phone: phoneSchema,
    message: optional(3000),
    resumeId: z.string().uuid('Add your CV as a PDF'),
  })
  .strict();

/** The contact page. */
export const contactSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phone: phoneSchema.or(z.literal('')).transform((value) => value || null),
    message: z.string().trim().min(10, 'Write at least a sentence').max(3000, 'Keep this under 3000 characters'),
  })
  .strict();

export const messageStatusSchema = z.object({ status: keys(MESSAGE_STATUS_LABEL) }).strict();
export const messageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  status: keys(MESSAGE_STATUS_LABEL).optional(),
});

export const updateApplicationSchema = z
  .object({ status: keys(APPLICATION_STATUS_LABEL), note: optional(2000) })
  .strict();

export const contentQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(500).default(1) });
export const applicationQuerySchema = contentQuerySchema.extend({
  status: keys(APPLICATION_STATUS_LABEL).optional(),
  job: z.string().uuid().optional(),
});
export const contentIdSchema = z.object({ id: z.string().uuid() });
export const contentSlugSchema = z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,199}$/) });

export type ArticleInput = z.infer<typeof articleSchema>;
export type JobInput = z.infer<typeof jobSchema>;
export type ApplyInput = z.infer<typeof applySchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type MessageQuery = z.infer<typeof messageQuerySchema>;
export type ApplicationQuery = z.infer<typeof applicationQuerySchema>;

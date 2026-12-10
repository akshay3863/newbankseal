import { z } from 'zod';
import { ANALYTICS_RANGES } from '@/domain/admin/analytics';

export const adminAnalyticsQuerySchema = z.object({
  range: z.enum(ANALYTICS_RANGES).default('28d'),
});

export type AdminAnalyticsQuery = z.infer<typeof adminAnalyticsQuerySchema>;

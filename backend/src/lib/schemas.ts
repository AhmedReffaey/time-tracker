/** Reusable Zod building blocks for route schemas. */
import { z } from 'zod';

export const uuidParam = z.object({ id: z.uuid('Invalid id') });

/** Calendar date in the company time zone, e.g. 2026-12-16 */
export const isoDate = z.iso.date('Expected a date in the format YYYY-MM-DD');

/** Absolute timestamp with an explicit offset, e.g. 2026-12-16T09:00:00+02:00 */
export const isoDateTime = z.iso.datetime({ offset: true, error: 'Expected an ISO-8601 date-time with time zone' });

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export function paginate<T>(data: T[], page: number, pageSize: number, total: number): Paginated<T> {
  return { data, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

export const rangeFor = (page: number, pageSize: number): [number, number] => [
  (page - 1) * pageSize,
  page * pageSize - 1,
];

/** `from`/`to` must be given together. */
export const dateRangeQuery = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: '`from` and `to` must be provided together',
    path: ['to'],
  });

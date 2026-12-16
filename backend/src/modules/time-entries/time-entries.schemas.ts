import { z } from 'zod';
import { isoDate, isoDateTime, paginationQuery } from '../../lib/schemas.js';

const bothOrNone = (q: { from?: string; to?: string }) => (q.from === undefined) === (q.to === undefined);

export const myEntriesQuery = paginationQuery
  .extend({ from: isoDate.optional(), to: isoDate.optional() })
  .refine(bothOrNone, { message: '`from` and `to` must be provided together', path: ['to'] });

export const listEntriesQuery = paginationQuery
  .extend({
    userId: z.uuid().optional(),
    status: z.enum(['pending', 'approved', 'corrected']).optional(),
    /** single calendar day */
    date: isoDate.optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    /** only entries that are still running */
    open: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  })
  .refine(bothOrNone, { message: '`from` and `to` must be provided together', path: ['to'] })
  .refine((q) => !(q.date && q.from), { message: 'Use either `date` or `from`/`to`', path: ['date'] });

export const correctEntryBody = z
  .object({
    clockIn: isoDateTime.optional(),
    clockOut: isoDateTime.optional(),
    note: z
      .string({ error: 'A correction note is required' })
      .trim().min(3, 'A correction note of at least 3 characters is required').max(500),
  })
  .refine((b) => b.clockIn !== undefined || b.clockOut !== undefined, {
    message: 'Provide a corrected clock-in and/or clock-out time',
    path: ['clockIn'],
  })
  .refine((b) => !b.clockIn || !b.clockOut || new Date(b.clockOut) > new Date(b.clockIn), {
    message: 'Clock-out must be after clock-in',
    path: ['clockOut'],
  });

export const bulkApproveBody = z.object({
  ids: z.array(z.uuid()).min(1, 'Select at least one entry').max(100),
});

export type MyEntriesQuery = z.infer<typeof myEntriesQuery>;
export type ListEntriesQuery = z.infer<typeof listEntriesQuery>;
export type CorrectEntryBody = z.infer<typeof correctEntryBody>;

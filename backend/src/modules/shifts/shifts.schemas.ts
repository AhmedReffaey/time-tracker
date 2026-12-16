import { z } from 'zod';
import { dateRangeQuery, isoDate, isoDateTime } from '../../lib/schemas.js';

const MAX_SHIFT_MS = 16 * 60 * 60 * 1000;

const location = z.string().trim().min(1, 'Location is required').max(120);
const notes = z.string().trim().max(500).nullable();

export const myShiftsQuery = dateRangeQuery;

export const listShiftsQuery = z
  .object({
    userId: z.uuid().optional(),
    /** any date inside the wanted week (Monday-based) */
    week: isoDate.optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    status: z.enum(['scheduled', 'cancelled']).optional(),
  })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: '`from` and `to` must be provided together',
    path: ['to'],
  })
  .refine((q) => !(q.week && q.from), { message: 'Use either `week` or `from`/`to`', path: ['week'] });

export const createShiftBody = z
  .object({
    userId: z.uuid('Select an employee'),
    plannedStart: isoDateTime,
    plannedEnd: isoDateTime,
    location,
    notes: notes.optional(),
  })
  .refine((b) => new Date(b.plannedEnd) > new Date(b.plannedStart), {
    message: 'The shift must end after it starts',
    path: ['plannedEnd'],
  })
  .refine((b) => new Date(b.plannedEnd).getTime() - new Date(b.plannedStart).getTime() <= MAX_SHIFT_MS, {
    message: 'A shift can be at most 16 hours long',
    path: ['plannedEnd'],
  });

export const updateShiftBody = z
  .object({
    plannedStart: isoDateTime.optional(),
    plannedEnd: isoDateTime.optional(),
    location: location.optional(),
    notes: notes.optional(),
    status: z.enum(['scheduled', 'cancelled']).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Provide at least one field to update' });

export type CreateShiftBody = z.infer<typeof createShiftBody>;
export type UpdateShiftBody = z.infer<typeof updateShiftBody>;
export type ListShiftsQuery = z.infer<typeof listShiftsQuery>;

export { MAX_SHIFT_MS };

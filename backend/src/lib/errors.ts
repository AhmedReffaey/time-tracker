import { STATUS_CODES } from 'node:http';

/** The one error shape every endpoint returns. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
}

export class AppError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

export const badRequest = (message: string) => new AppError(400, message);
export const unauthorized = (message = 'Authentication required') => new AppError(401, message);
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new AppError(403, message);
export const notFound = (message = 'Resource not found') => new AppError(404, message);
export const conflict = (message: string) => new AppError(409, message);

export function toErrorBody(statusCode: number, message: string): ErrorBody {
  return { statusCode, error: STATUS_CODES[statusCode] ?? 'Error', message };
}

/**
 * Stable error codes raised by the Postgres state machine
 * (see supabase/migrations/0003_time_tracking_functions.sql).
 */
const DB_ERRORS: Record<string, [status: number, message: string]> = {
  ALREADY_CLOCKED_IN: [409, 'You are already clocked in'],
  NOT_CLOCKED_IN: [409, 'You are not clocked in'],
  ENTRY_NOT_FOUND: [404, 'Time entry not found'],
  ENTRY_CLOSED: [409, 'This time entry is already closed'],
  ENTRY_STILL_OPEN: [409, 'The employee is still clocked in — the entry can be approved after clock-out'],
  BREAK_ALREADY_RUNNING: [409, 'A break is already running'],
  BREAK_NOT_FOUND: [404, 'Break not found'],
  BREAK_ALREADY_ENDED: [409, 'This break has already ended'],
  CORRECTION_NOTE_REQUIRED: [400, 'A correction note is required'],
  INVALID_TIME_RANGE: [400, 'Clock-out must be after clock-in'],
  TIME_IN_FUTURE: [400, 'Times cannot be in the future'],
  BREAKS_OUTSIDE_ENTRY: [400, 'The corrected times must include all recorded breaks'],
};

interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string | null;
}

/** Translates a Supabase/PostgREST error into an AppError with a safe message. */
export function fromDbError(error: PostgrestLikeError): AppError {
  const message = error.message ?? '';
  const known = DB_ERRORS[message.trim()];
  if (known) return new AppError(known[0], known[1]);

  switch (error.code) {
    case '23P01': // exclusion_violation
      if (message.includes('shifts_no_overlap')) {
        return conflict('This employee already has a shift in that time range');
      }
      return conflict('The times overlap with another time entry of this employee');
    case '23505': // unique_violation
      return conflict('This record already exists');
    case '23503': // foreign_key_violation
      return badRequest('A referenced record does not exist');
    case '23514': // check_violation
      return badRequest('The submitted values violate a data rule');
    case '22P02': // invalid_text_representation
      return badRequest('Invalid identifier');
    case 'PGRST116': // .single() returned no rows
      return notFound();
    default:
      return new AppError(500, 'Database request failed', { cause: error });
  }
}

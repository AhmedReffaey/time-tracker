import { z } from 'zod';
import { emailSchema, passwordSchema } from '../../lib/schemas.js';

export const registerBody = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: emailSchema,
  password: passwordSchema,
});

export const loginBody = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(72),
});

export const forgotPasswordBody = z.object({ email: emailSchema });

export const refreshBody = z.object({ refreshToken: z.string().min(10).max(2048) });

export const updateMeBody = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
});

export const AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export const avatarFile = z.object({
  mimetype: z.enum(Object.keys(AVATAR_TYPES) as [keyof typeof AVATAR_TYPES, ...(keyof typeof AVATAR_TYPES)[]], {
    error: 'Avatar must be a JPEG, PNG or WebP image',
  }),
  size: z.number().int().positive('The uploaded file is empty').max(2 * 1024 * 1024, 'Avatar must be 2 MB or smaller'),
});

export type RegisterBody = z.infer<typeof registerBody>;
export type LoginBody = z.infer<typeof loginBody>;

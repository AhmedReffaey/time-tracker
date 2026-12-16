/** Client-side mirrors of the API's Zod rules — instant feedback, the API stays authoritative. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: string): string | null {
  if (!value.trim()) return 'Email is required';
  return EMAIL.test(value.trim()) ? null : 'Enter a valid email address';
}

export function validateNewPassword(value: string): string | null {
  if (value.length < 8) return 'Password must be at least 8 characters';
  if (value.length > 72) return 'Password must be at most 72 characters';
  if (!/[A-Za-z]/.test(value)) return 'Password must contain a letter';
  if (!/\d/.test(value)) return 'Password must contain a number';
  return null;
}

export function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2) return 'Name must be at least 2 characters';
  if (trimmed.length > 120) return 'Name is too long';
  return null;
}

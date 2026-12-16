import { request } from './client';
import type {
  BreakDto,
  ClockStatusDto,
  Paginated,
  ProfileDto,
  RegisterResult,
  SessionDto,
  ShiftDto,
  TimeEntryDto,
} from './types';

export const authApi = {
  login: (email: string, password: string) =>
    request<SessionDto>('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  register: (fullName: string, email: string, password: string) =>
    request<RegisterResult>('/auth/register', { method: 'POST', body: { fullName, email, password }, auth: false }),
  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
  refresh: (refreshToken: string) =>
    request<SessionDto>('/auth/refresh', { method: 'POST', body: { refreshToken }, auth: false }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  me: () => request<ProfileDto>('/auth/me'),
  updateMe: (fullName: string) => request<ProfileDto>('/auth/me', { method: 'PATCH', body: { fullName } }),
  uploadAvatar: (file: { uri: string; name: string; type: string }) => {
    const form = new FormData();
    // React Native's FormData accepts a { uri, name, type } file descriptor
    form.append('file', file as unknown as Blob);
    return request<ProfileDto>('/auth/me/avatar', { method: 'POST', body: form });
  },
};

export const clockApi = {
  status: () => request<ClockStatusDto>('/time-entries/current'),
  clockIn: () => request<TimeEntryDto>('/time-entries/clock-in', { method: 'POST' }),
  clockOut: () => request<TimeEntryDto>('/time-entries/clock-out', { method: 'POST' }),
  startBreak: (entryId: string) => request<BreakDto>(`/time-entries/${entryId}/breaks`, { method: 'POST' }),
  endBreak: (breakId: string) => request<BreakDto>(`/breaks/${breakId}/end`, { method: 'PATCH' }),
};

export const shiftsApi = {
  mine: (range?: { from: string; to: string }) => request<ShiftDto[]>('/shifts/my', { query: range }),
};

export const entriesApi = {
  mine: (query: { page?: number; pageSize?: number; from?: string; to?: string }) =>
    request<Paginated<TimeEntryDto>>('/time-entries/my', { query }),
};

export const queryKeys = {
  clock: ['clock'] as const,
  shifts: ['shifts', 'my'] as const,
  entries: ['entries'] as const,
  entriesWeek: (from: string) => ['entries', 'week', from] as const,
  entriesAll: ['entries', 'all'] as const,
  me: ['me'] as const,
};

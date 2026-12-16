import { env } from './env'
import { supabase } from './supabase'

/** The API's error shape: { statusCode, error, message } */
export class ApiError extends Error {
  readonly statusCode: number
  readonly error: string

  constructor(statusCode: number, error: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.error = error
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>

export function toQueryString(query?: Query): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as Partial<{ statusCode: number; error: string; message: string }>
    return new ApiError(res.status, body.error ?? res.statusText, body.message ?? 'Request failed')
  } catch {
    return new ApiError(res.status, res.statusText, `Request failed (${res.status})`)
  }
}

async function send(path: string, init: RequestInit & { query?: Query } = {}): Promise<Response> {
  const { query, headers, ...rest } = init
  let res: Response
  try {
    res = await fetch(`${env.apiUrl}${path}${toQueryString(query)}`, {
      ...rest,
      headers: { Accept: 'application/json', ...(await authHeader()), ...headers },
    })
  } catch {
    throw new ApiError(0, 'Network Error', 'Cannot reach the server — check your connection')
  }

  if (!res.ok) {
    const error = await toApiError(res)
    // token rejected → end the session; the auth provider redirects to /login
    if (res.status === 401) void supabase.auth.signOut({ scope: 'local' })
    throw error
  }
  return res
}

async function json<T>(path: string, init: Omit<RequestInit, 'body'> & { query?: Query; body?: unknown } = {}): Promise<T> {
  const { body, ...rest } = init
  const res = await send(path, {
    ...rest,
    ...(body !== undefined
      ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...rest.headers } }
      : {}),
  })
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export interface DownloadedFile {
  blob: Blob
  filename: string
  storageUrl: string | null
}

export const api = {
  get: <T>(path: string, query?: Query) => json<T>(path, { method: 'GET', query }),
  post: <T>(path: string, body?: unknown) => json<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => json<T>(path, { method: 'PATCH', body }),

  async download(path: string, query?: Query): Promise<DownloadedFile> {
    const res = await send(path, { method: 'GET', query, headers: { Accept: 'text/csv' } })
    const disposition = res.headers.get('Content-Disposition') ?? ''
    const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'export.csv'
    return { blob: await res.blob(), filename, storageUrl: res.headers.get('X-Export-Url') }
  },
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Something went wrong'
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

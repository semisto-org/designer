import { ApiError } from '@/lib/api'

/** The server's own sentence when it wrote one, else ours: nobody has to read « HTTP 404 ». */
export function saidBy(error: unknown, otherwise: string): string {
  return error instanceof ApiError && typeof error.data.message === 'string' && error.data.message ? error.data.message : otherwise
}

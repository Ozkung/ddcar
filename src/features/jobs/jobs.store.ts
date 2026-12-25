'use client'

import { getJson, invalidateQueries, useCached, type CachedResult } from '@/lib/query-store'
import type { JobDetail, JobRow } from './components/report-shared'

/** Operational data: short TTL so another user's change is not hidden for long. */
export const JOB_LIST_TTL_MS = 30_000
export const JOB_DETAIL_TTL_MS = 60_000

export type JobListResponse = {
  data: JobRow[]
  total: number
  page: number
  pageSize: number
  counts: Record<string, number>
}

const LIST_PREFIX = 'jobs:list:'
const DETAIL_PREFIX = 'jobs:detail:'

export function jobListKey(params: URLSearchParams): string {
  return `${LIST_PREFIX}${params.toString()}`
}

/** One page of the report, cached by its full query string. */
export function useJobList(params: URLSearchParams): CachedResult<JobListResponse> {
  const qs = params.toString()
  return useCached<JobListResponse>(`${LIST_PREFIX}${qs}`, () => getJson(`/api/jobs?${qs}`), JOB_LIST_TTL_MS)
}

/** A job with its status history; `null` id disables the subscription. */
export function useJobDetail(id: string | null): CachedResult<JobDetail> {
  return useCached<JobDetail>(id ? `${DETAIL_PREFIX}${id}` : null, () => getJson(`/api/jobs/${id}`), JOB_DETAIL_TTL_MS)
}

/** After any status change: every list page and every detail may have moved. */
export function invalidateJobs(): void {
  invalidateQueries(LIST_PREFIX)
  invalidateQueries(DETAIL_PREFIX)
}

/** After editing one job's fields: that job and the lists that show it. */
export function invalidateJob(id: string): void {
  invalidateQueries(`${DETAIL_PREFIX}${id}`)
  invalidateQueries(LIST_PREFIX)
}

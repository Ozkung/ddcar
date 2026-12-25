import JobReport from '@/features/jobs/components/JobReport'
import { PERMISSIONS, hasPermission } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function ReportPage() {
  const access = await requirePagePermission(PERMISSIONS.JOBS_VIEW)
  // One grant covers everything about a job, status included. The API still
  // checks ownership for jobs.edit_own, so the control may be refused per row.
  const canEdit = hasPermission(access, PERMISSIONS.JOBS_EDIT_ANY) || hasPermission(access, PERMISSIONS.JOBS_EDIT_OWN)
  return <JobReport canEdit={canEdit} />
}

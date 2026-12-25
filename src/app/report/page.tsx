import JobReport from '@/features/jobs/components/JobReport'
import { PERMISSIONS, hasPermission } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function ReportPage() {
  const access = await requirePagePermission(PERMISSIONS.JOBS_VIEW)
  return (
    <JobReport
      canChangeStatus={hasPermission(access, PERMISSIONS.JOBS_CHANGE_STATUS)}
      canRevert={hasPermission(access, PERMISSIONS.JOBS_REVERT_STATUS)}
    />
  )
}

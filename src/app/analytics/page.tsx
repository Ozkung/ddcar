import AnalyticsDashboard from '@/features/analytics/components/AnalyticsDashboard'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function AnalyticsPage() {
  await requirePagePermission(PERMISSIONS.ANALYTICS_VIEW)
  return <AnalyticsDashboard />
}

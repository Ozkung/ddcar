import { BusinessError, type Transaction } from '@/features/shared/transactions'

export async function softDeleteById(
  tx: Transaction,
  model: 'member' | 'vehicle' | 'lead' | 'deal' | 'quotation' | 'crmActivity' | 'liffRegistration' | 'liffVehicle' | 'memberVehicle',
  id: string,
  actorId?: string | null,
) {
  const now = new Date()
  const data = { deletedAt: now, deletedBy: actorId ?? null } as any
  const m = (tx as any)[model]
  const row = await m.findFirst({ where: { id, deletedAt: null }, select: { id: true } })
  if (!row) throw new BusinessError('ไม่พบข้อมูล', 404)
  return m.update({ where: { id }, data })
}

export function activeWhere<T extends Record<string, unknown>>(where: T = {} as T): T & { deletedAt: null } {
  return { ...where, deletedAt: null }
}

import { BusinessError } from './transactions'

export function businessResponse(error: unknown): Response {
  if (error instanceof BusinessError) return Response.json({ error: error.message }, { status: error.status })
  console.error(error)
  return Response.json({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
}

import { BusinessError } from './transactions'

export function businessResponse(error: unknown): Response {
  if (error instanceof BusinessError) return Response.json({ error: error.message }, { status: error.status })
  console.error(error)
  return Response.json({ error: 'Internal server error' }, { status: 500 })
}

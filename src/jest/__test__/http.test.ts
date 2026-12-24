import { BusinessError } from '@/features/shared/transactions'
import { businessResponse } from '@/features/shared/http'

describe('businessResponse', () => {
  it('returns BusinessError status and message', async () => {
    const res = businessResponse(new BusinessError('bad input', 400))
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'bad input' })
  })

  it('defaults to 422 for BusinessError', async () => {
    const res = businessResponse(new BusinessError('nope'))
    expect(res.status).toBe(422)
    await expect(res.json()).resolves.toEqual({ error: 'nope' })
  })

  it('masks unknown errors as 500', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const res = businessResponse(new Error('secret'))
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toEqual({ error: 'เกิดข้อผิดพลาดในระบบ' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

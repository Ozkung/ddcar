'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, Checkbox, Form, Input, Spin, Typography } from 'antd'
import { UserOutlined } from '@ant-design/icons'
import { submitLiffRegistration, type RegistrationInput } from '../registration.actions'
import { useLiffSession } from './LiffSessionProvider'

type FormValues = Omit<RegistrationInput, 'shopCode' | 'idToken'>

export default function PersonalRegistrationForm({ shopCode, shopName }: { shopCode: string; shopName: string }) {
  const router = useRouter()
  const { session, idToken, ready, error: authError, setSession } = useLiffSession()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(values: FormValues) {
    if (!idToken) {
      setError('ยังเชื่อมต่อ LINE ไม่สำเร็จ กรุณาเปิดหน้านี้ผ่านแอป LINE อีกครั้ง')
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await submitLiffRegistration({ ...values, shopCode, idToken })
      if (!result.ok) { setError(result.error); return }
      setSession(result.session)
      router.push(`/liff/garage?shop=${encodeURIComponent(shopCode)}`)
    } catch { setError('บันทึกไม่สำเร็จ กรุณาลองใหม่') }
    finally { setSaving(false) }
  }

  const requiredConsent = {
    validator: (_: unknown, value: boolean) => value ? Promise.resolve() : Promise.reject(new Error('กรุณายอมรับก่อนดำเนินการต่อ')),
  }

  return (
    <Card style={{ borderRadius: 18 }}>
      <UserOutlined style={{ fontSize: 28, color: '#2563eb' }} />
      <Typography.Title level={3} style={{ marginTop: 8, marginBottom: 0 }}>ลงทะเบียนข้อมูลส่วนตัว</Typography.Title>
      <Typography.Paragraph type="secondary">{shopName} - กรอกข้อมูลเพื่อใช้งานบริการ</Typography.Paragraph>

      {!ready ? (
        <div style={{ padding: '24px 0', textAlign: 'center' }}>
          <Spin /> <Typography.Text type="secondary" style={{ marginLeft: 8 }}>กำลังเชื่อมต่อ LINE…</Typography.Text>
        </div>
      ) : authError ? (
        <Alert type="error" showIcon message={authError} />
      ) : session ? (
        <Alert type="success" showIcon message="ลงทะเบียนแล้ว" description={
          <Button type="link" href={`/liff/garage?shop=${encodeURIComponent(shopCode)}`}>ไปหน้า Garage</Button>
        } />
      ) : (
        <Form layout="vertical" onFinish={submit}>
          {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
          <Form.Item name="firstName" label="ชื่อ" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input maxLength={100} autoComplete="given-name" />
          </Form.Item>
          <Form.Item name="lastName" label="นามสกุล" rules={[{ required: true, message: 'กรุณากรอกนามสกุล' }]}>
            <Input maxLength={100} autoComplete="family-name" />
          </Form.Item>
          <Form.Item name="birthDate" label="วันเกิด" rules={[{ required: true, message: 'กรุณาเลือกวันเกิด' }]}>
            <Input type="date" autoComplete="bday" />
          </Form.Item>
          <Form.Item name="email" label="อีเมล" rules={[{ required: true, message: 'กรุณากรอกอีเมล' }, { type: 'email', message: 'รูปแบบอีเมลไม่ถูกต้อง' }]}>
            <Input type="email" maxLength={254} autoComplete="email" />
          </Form.Item>
          <Form.Item name="phone" label="เบอร์โทรศัพท์" rules={[{ required: true, message: 'กรุณากรอกเบอร์โทร' }]}>
            <Input type="tel" maxLength={20} autoComplete="tel" placeholder="08X-XXX-XXXX" />
          </Form.Item>
          <Form.Item name="pdpaAccepted" valuePropName="checked" rules={[requiredConsent]}>
            <Checkbox>ยอมรับ<a href="/privacy" target="_blank" rel="noreferrer">นโยบายความเป็นส่วนตัว (PDPA)</a></Checkbox>
          </Form.Item>
          <Form.Item name="touAccepted" valuePropName="checked" rules={[requiredConsent]}>
            <Checkbox>ยอมรับ<a href="/terms" target="_blank" rel="noreferrer">ข้อกำหนดการใช้งาน (TOU)</a></Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block loading={saving} disabled={!idToken}>ลงทะเบียน</Button>
        </Form>
      )}
    </Card>
  )
}

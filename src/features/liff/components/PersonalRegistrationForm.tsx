'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Alert, Button, Card, Checkbox, Form, Input, Typography } from 'antd'
import { UserOutlined } from '@ant-design/icons'
import { submitLiffRegistration, type RegistrationInput } from '../registration.actions'
import { useLiffSession } from './LiffSessionProvider'

export default function PersonalRegistrationForm({ shopCode, shopName }: { shopCode: string; shopName: string }) {
  const router = useRouter()
  const { session, ready, setSession } = useLiffSession()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function submit(values: Omit<RegistrationInput, 'shopCode'>) {
    setSaving(true)
    setError('')
    try {
      const result = await submitLiffRegistration({ ...values, shopCode })
      if (!result.ok) { setError(result.error); return }
      setSession(result.session)
      router.push(`/liff/garage?shop=${encodeURIComponent(shopCode)}`)
    } catch { setError('บันทึกไม่สำเร็จ กรุณาลองใหม่') }
    finally { setSaving(false) }
  }
  const requiredConsent = {
    validator: (_: unknown, value: boolean) => value ? Promise.resolve() : Promise.reject(new Error('กรุณายืนยันรายการนี้')),
  }
  return (
    <Card style={{ borderRadius: 18 }}>
      <UserOutlined style={{ fontSize: 28, color: '#2563eb' }} />
      <Typography.Title level={3} style={{ marginTop: 8, marginBottom: 0 }}>ลงทะเบียนข้อมูลส่วนตัว</Typography.Title>
      <Typography.Paragraph type="secondary">{shopName} · เพิ่มรถภายหลังได้ตามต้องการ</Typography.Paragraph>
      {ready && session?.shopCode === shopCode ? (
        <Alert type="success" showIcon message="ลงทะเบียนแล้ว" description={
          <Button type="link" href={`/liff/garage?shop=${encodeURIComponent(shopCode)}`}>ไปที่ Garage</Button>
        } />
      ) : <Form layout="vertical" onFinish={submit}>
        {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
        <Form.Item name="firstName" label="ชื่อ" rules={[{ required: true, message: 'กรุณาระบุชื่อ' }]}>
          <Input maxLength={100} autoComplete="given-name" />
        </Form.Item>
        <Form.Item name="lastName" label="นามสกุล" rules={[{ required: true, message: 'กรุณาระบุนามสกุล' }]}>
          <Input maxLength={100} autoComplete="family-name" />
        </Form.Item>
        <Form.Item name="birthDate" label="วันเกิด" rules={[{ required: true, message: 'กรุณาระบุวันเกิด' }]}>
          <Input type="date" autoComplete="bday" />
        </Form.Item>
        <Form.Item name="email" label="อีเมล" rules={[{ required: true, message: 'กรุณาระบุอีเมล' }, { type: 'email', message: 'อีเมลไม่ถูกต้อง' }]}>
          <Input type="email" maxLength={254} autoComplete="email" />
        </Form.Item>
        <Form.Item name="phone" label="เบอร์โทรศัพท์" rules={[{ required: true, message: 'กรุณาระบุเบอร์โทร' }]}>
          <Input type="tel" maxLength={20} autoComplete="tel" placeholder="08X-XXX-XXXX" />
        </Form.Item>
        <Form.Item name="pdpaAccepted" valuePropName="checked" rules={[requiredConsent]}>
          <Checkbox>รับทราบ<a href="/privacy" target="_blank" rel="noreferrer">ประกาศความเป็นส่วนตัว (PDPA)</a></Checkbox>
        </Form.Item>
        <Form.Item name="touAccepted" valuePropName="checked" rules={[requiredConsent]}>
          <Checkbox>ยอมรับ<a href="/terms" target="_blank" rel="noreferrer">ข้อกำหนดการใช้งาน (TOU)</a></Checkbox>
        </Form.Item>
        <Button type="primary" htmlType="submit" size="large" block loading={saving}>ลงทะเบียน</Button>
      </Form>}
    </Card>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { Alert, Button, Card, Form, Space, Spin, Typography, message } from 'antd'
import { addCustomerVehicle, listCustomerVehicles, type VehicleInput } from '../registration.actions'
import { useLiffSession } from './LiffSessionProvider'
import VehicleFields from './VehicleFields'
import GarageRepairStatus from './GarageRepairStatus'

type Vehicle = { id: string; licensePlate: string; vehicleMake: string; vehicleModel: string; vehicleYear: number | null }

export default function GarageClient({ shopCode }: { shopCode?: string }) {
  const { session, ready, error: authError } = useLiffSession()
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm<VehicleInput>()
  const token = session && session.profile.shopCode === shopCode ? session.token : undefined
  // Derived rather than cleared from an effect: with no token there is nothing
  // to show regardless of what a previous token loaded.
  const shown = token ? vehicles : []

  useEffect(() => {
    if (!token) return
    let active = true
    listCustomerVehicles(token).then(data => { if (active) setVehicles(data) })
      .catch(() => { if (active) message.error('โหลดรายการรถไม่สำเร็จ') })
    return () => { active = false }
  }, [token])

  async function save(values: VehicleInput) {
    if (!token) return
    setSaving(true)
    try {
      const result = await addCustomerVehicle(token, values)
      if (!result.ok) { message.error(result.error); return }
      setVehicles(prev => [result.vehicle, ...prev])
      form.resetFields()
      setAdding(false)
      message.success('เพิ่มรถแล้ว')
    } catch { message.error('บันทึกไม่สำเร็จ') }
    finally { setSaving(false) }
  }

  return <Space direction="vertical" size={16} style={{ width: '100%' }}>
    <Card style={{ borderRadius: 16 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>รถของฉัน</Typography.Title>
      {!ready && <div style={{ padding: '16px 0' }}><Spin /> <Typography.Text type="secondary" style={{ marginLeft: 8 }}>กำลังเชื่อมต่อ LINE…</Typography.Text></div>}
      {ready && authError && <Alert type="error" showIcon message={authError} />}
      {ready && !authError && !token && <Alert type="info" showIcon message="ลงทะเบียนข้อมูลส่วนตัวก่อนเพิ่มรถ" action={
        <Button type="link" href={`/liff/register?shop=${encodeURIComponent(shopCode ?? '')}`}>ลงทะเบียน</Button>
      } />}
      {token && <>
        {shown.length === 0 && <Typography.Paragraph type="secondary">ยังไม่มีรถที่ลงทะเบียน สามารถเพิ่มภายหลังได้</Typography.Paragraph>}
        {shown.map(v => <Card key={v.id} size="small" style={{ marginBottom: 10 }}>
          <Typography.Text strong>{v.licensePlate}</Typography.Text>
          <div>{v.vehicleMake} {v.vehicleModel}{v.vehicleYear ? ` · ${v.vehicleYear}` : ''}</div>
        </Card>)}
        {adding ? <Form form={form} layout="vertical" onFinish={save}>
          <VehicleFields />
          <Space><Button onClick={() => setAdding(false)}>ยกเลิก</Button>
            <Button type="primary" htmlType="submit" loading={saving}>บันทึกรถ</Button></Space>
        </Form> : <Button type="primary" onClick={() => setAdding(true)}>เพิ่มรถ</Button>}
      </>}
    </Card>
    <GarageRepairStatus repairs={[]} />
  </Space>
}

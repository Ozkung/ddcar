'use client'

import { useState } from 'react'
import { Button, Card, Form, Input, Select, Space, Typography, message } from 'antd'
import { addShopVehicle, searchShopRegistrations, type VehicleInput } from '../registration.actions'
import VehicleFields from './VehicleFields'

export default function ShopVehicleRegistration() {
  const [matches, setMatches] = useState<{ id: string; customerName: string; phone: string }[]>([])
  const [selected, setSelected] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [form] = Form.useForm<VehicleInput>()
  async function search(phone: string) {
    setSelected(undefined)
    try { setMatches(await searchShopRegistrations(phone)) }
    catch { message.error('ค้นหาลูกค้าไม่สำเร็จ') }
  }
  async function save(values: VehicleInput) {
    if (!selected) return
    setBusy(true)
    try {
      const result = await addShopVehicle(selected, values)
      if (!result.ok) { message.error(result.error); return }
      message.success('เพิ่มรถให้ลูกค้าแล้ว')
      form.resetFields()
    } catch { message.error('บันทึกไม่สำเร็จ') }
    finally { setBusy(false) }
  }
  return <Card style={{ maxWidth: 640, margin: '24px auto', borderRadius: 16 }}>
    <Typography.Title level={3}>เพิ่มรถให้ลูกค้า</Typography.Title>
    <Typography.Paragraph type="secondary">ค้นหาลูกค้าที่ลงทะเบียนข้อมูลส่วนตัวแล้ว</Typography.Paragraph>
    <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
      <Input.Search placeholder="เบอร์โทรศัพท์" onSearch={search} enterButton="ค้นหา" />
    </Space.Compact>
    <Select style={{ width: '100%', marginBottom: 20 }} placeholder="เลือกลูกค้า" value={selected}
      onChange={setSelected} options={matches.map(m => ({ value: m.id, label: `${m.customerName} · ${m.phone}` }))} />
    {selected && <Form form={form} layout="vertical" onFinish={save}>
      <VehicleFields />
      <Button type="primary" htmlType="submit" loading={busy}>บันทึกรถ</Button>
    </Form>}
  </Card>
}

'use client'

import { Form, Input, InputNumber } from 'antd'

export default function VehicleFields() {
  return <>
    <Form.Item name="licensePlate" label="ทะเบียนรถ" rules={[{ required: true, message: 'กรุณาระบุทะเบียน' }]}>
      <Input maxLength={100} placeholder="กข 1234" />
    </Form.Item>
    <Form.Item name="vehicleMake" label="ยี่ห้อรถ" rules={[{ required: true, message: 'กรุณาระบุยี่ห้อ' }]}>
      <Input maxLength={100} placeholder="เช่น Toyota" />
    </Form.Item>
    <Form.Item name="vehicleModel" label="รุ่นรถ" rules={[{ required: true, message: 'กรุณาระบุรุ่น' }]}>
      <Input maxLength={100} placeholder="เช่น Yaris" />
    </Form.Item>
    <Form.Item name="vehicleYear" label="ปีรถ (ค.ศ.)">
      <InputNumber min={1900} max={new Date().getFullYear() + 1} style={{ width: '100%' }} />
    </Form.Item>
  </>
}

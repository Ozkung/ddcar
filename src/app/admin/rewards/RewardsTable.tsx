'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Table, Tag, Button, Typography, Space, Modal, Form,
  Input, InputNumber, Alert, Switch,
} from 'antd'
import { PlusOutlined, EditOutlined } from '@ant-design/icons'

const { Title } = Typography

interface Reward {
  id: string
  name: string
  description: string | null
  pointsCost: number
  stock: number | null
  isActive: boolean
}

export function RewardsTable({ rewards }: { rewards: Reward[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Reward | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [form] = Form.useForm()

  function openCreate() {
    setEditing(null)
    form.resetFields()
    setOpen(true)
  }

  function openEdit(reward: Reward) {
    setEditing(reward)
    form.setFieldsValue({
      name: reward.name, description: reward.description ?? '',
      pointsCost: reward.pointsCost, stock: reward.stock, isActive: reward.isActive,
    })
    setOpen(true)
  }

  async function onFinish(values: { name: string; description?: string; pointsCost: number; stock?: number; isActive?: boolean }) {
    setLoading(true); setError(null)
    try {
      const url = editing ? `/api/admin/rewards/${editing.id}` : '/api/admin/rewards'
      const method = editing ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setOpen(false); router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally { setLoading(false) }
  }

  const columns = [
    { title: 'ชื่อ', dataIndex: 'name', key: 'name' },
    { title: 'แต้มที่ใช้แลก', dataIndex: 'pointsCost', key: 'pointsCost' },
    { title: 'คงเหลือ', dataIndex: 'stock', key: 'stock', render: (s: number | null) => s ?? 'ไม่จำกัด' },
    {
      title: 'สถานะ', dataIndex: 'isActive', key: 'isActive',
      render: (active: boolean) => <Tag color={active ? 'green' : 'default'}>{active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</Tag>,
    },
    {
      title: '', key: 'actions',
      render: (_: unknown, record: Reward) => (
        <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>แก้ไข</Button>
      ),
    },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>ของรางวัล</Title>
        <Space>
          <Link href="/admin/crm/customers"><Button>ลูกค้า CRM</Button></Link>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>เพิ่มของรางวัล</Button>
        </Space>
      </div>
      <Table dataSource={rewards} columns={columns} rowKey="id" pagination={false} />

      <Modal title={editing ? 'แก้ไขของรางวัล' : 'เพิ่มของรางวัล'} open={open} onCancel={() => setOpen(false)} footer={null}>
        {error && <Alert message={error} type="error" style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="รายละเอียด" name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item label="แต้มที่ใช้แลก" name="pointsCost" rules={[{ required: true, message: 'กรุณาระบุแต้ม' }]}>
            <InputNumber style={{ width: '100%' }} min={1} />
          </Form.Item>
          <Form.Item label="จำนวนคงเหลือ (เว้นว่าง = ไม่จำกัด)" name="stock">
            <InputNumber style={{ width: '100%' }} min={0} />
          </Form.Item>
          {editing && (
            <Button
              type="link"
              style={{ padding: '4px 0', marginTop: -12, marginBottom: 8 }}
              onClick={() => form.setFieldsValue({ stock: null })}
            >
              ตั้งเป็นไม่จำกัด
            </Button>
          )}
          {editing && (
            <Form.Item label="เปิดใช้งาน" name="isActive" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" loading={loading}>บันทึก</Button>
        </Form>
      </Modal>
    </div>
  )
}

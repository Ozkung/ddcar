'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button, Input, Modal, Select, Space, Table, Tag, Typography, message } from 'antd'

const { Title, Text } = Typography

interface Customer {
  id: string
  name: string
  phone: string
  email: string | null
  lineUserId: string | null
  status: string
  source: string
  pointsBalance: number
  tier: string
  createdAt: string
}

interface DuplicateGroup {
  reason: 'PHONE_NORM' | 'LINE_USER_ID' | 'EMAIL_NORM'
  value: string
  members: Customer[]
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด')
  return data
}

const reasonLabel: Record<DuplicateGroup['reason'], string> = {
  PHONE_NORM: 'เบอร์โทรซ้ำ',
  LINE_USER_ID: 'LINE ซ้ำ',
  EMAIL_NORM: 'อีเมลซ้ำ',
}

export function CrmCustomersTable({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Customer[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [dupOpen, setDupOpen] = useState(false)
  const [dupLoading, setDupLoading] = useState(false)
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([])
  const [mergeTarget, setMergeTarget] = useState<Record<string, string>>({})
  const [mergeSource, setMergeSource] = useState<Record<string, string>>({})

  const load = async (q: string) => {
    setLoading(true)
    try {
      const data = await api(`/api/crm/customers?search=${encodeURIComponent(q)}`)
      setRows(Array.isArray(data) ? data : [])
    } catch (error: any) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => { void load(search) }, 250)
    return () => clearTimeout(timer)
  }, [search])

  const loadDuplicates = async () => {
    setDupLoading(true)
    try {
      const data = await api('/api/crm/customers/duplicates')
      setDuplicates(Array.isArray(data) ? data : [])
    } catch (error: any) {
      message.error(error.message)
    } finally {
      setDupLoading(false)
    }
  }

  const openDuplicates = async () => {
    setDupOpen(true)
    await loadDuplicates()
  }

  const mergeGroup = async (group: DuplicateGroup) => {
    const key = `${group.reason}:${group.value}`
    const targetId = mergeTarget[key]
    const sourceId = mergeSource[key]
    if (!targetId || !sourceId) return message.warning('เลือกสมาชิกปลายทางและต้นทางก่อน')
    if (targetId === sourceId) return message.warning('ปลายทางและต้นทางต้องต่างกัน')
    try {
      await api('/api/crm/customers/merge', { method: 'POST', body: JSON.stringify({ targetId, sourceId }) })
      message.success('รวมสมาชิกเรียบร้อย')
      await Promise.all([load(search), loadDuplicates()])
    } catch (error: any) {
      message.error(error.message)
    }
  }

  const columns = [
    { title: 'ชื่อลูกค้า', dataIndex: 'name', key: 'name' },
    { title: 'เบอร์โทร', dataIndex: 'phone', key: 'phone' },
    { title: 'อีเมล', dataIndex: 'email', key: 'email', render: (value: string | null) => value || '-' },
    { title: 'LINE', dataIndex: 'lineUserId', key: 'lineUserId', render: (value: string | null) => (value ? <Tag color="green">ผูกแล้ว</Tag> : <Tag>ยังไม่ผูก</Tag>) },
    { title: 'สถานะ', dataIndex: 'status', key: 'status' },
    { title: 'แต้ม', dataIndex: 'pointsBalance', key: 'pointsBalance' },
    { title: '', key: 'actions', render: (_: unknown, record: Customer) => <Link href={`/admin/crm/customers/${record.id}`}>ดู CRM 360</Link> },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <Title level={4} style={{ margin: 0 }}>ลูกค้า CRM</Title>
        {canManage && <Button onClick={() => void openDuplicates()}>ตรวจรายการซ้ำ</Button>}
      </div>
      <Input.Search
        placeholder="ค้นชื่อ เบอร์โทร หรืออีเมล"
        allowClear
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{ marginBottom: 16, maxWidth: 360 }}
      />
      <Table dataSource={rows} columns={columns as any} rowKey="id" loading={loading} pagination={false} />

      <Modal title="รายการลูกค้าที่อาจซ้ำ" open={dupOpen} onCancel={() => setDupOpen(false)} footer={null} width={900}>
        {dupLoading ? <Text>กำลังโหลด...</Text> : duplicates.length === 0 ? <Text>ไม่พบรายการซ้ำ</Text> : (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            {duplicates.map(group => {
              const key = `${group.reason}:${group.value}`
              const options = group.members.map(member => ({ label: `${member.name} • ${member.phone}${member.lineUserId ? ' • LINE' : ''}`, value: member.id }))
              return (
                <div key={key} style={{ border: '1px solid #f0f0f0', borderRadius: 8, padding: 12 }}>
                  <div style={{ marginBottom: 8 }}>
                    <Tag color="orange">{reasonLabel[group.reason]}</Tag>
                    <Text strong>{group.value}</Text>
                  </div>
                  <Space wrap>
                    <Select placeholder="ปลายทาง (เก็บไว้)" style={{ width: 280 }} options={options} value={mergeTarget[key]} onChange={value => setMergeTarget(prev => ({ ...prev, [key]: value }))} />
                    <Select placeholder="ต้นทาง (รวมเข้าปลายทาง)" style={{ width: 280 }} options={options} value={mergeSource[key]} onChange={value => setMergeSource(prev => ({ ...prev, [key]: value }))} />
                    <Button type="primary" onClick={() => void mergeGroup(group)}>รวมสมาชิก</Button>
                  </Space>
                </div>
              )
            })}
          </Space>
        )}
      </Modal>
    </div>
  )
}

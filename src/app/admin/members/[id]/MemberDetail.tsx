'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Card, Typography, Tag, Table, Button, Modal, Form, InputNumber,
  Input, Select, Alert, Progress, Descriptions,
} from 'antd'
import type { MemberTier, PointTxnType } from '@prisma/client'

const { Title } = Typography

const TIER_LABELS: Record<MemberTier, string> = { SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum' }
const TIER_COLORS: Record<MemberTier, string> = { SILVER: 'default', GOLD: 'gold', PLATINUM: 'purple' }
const TXN_LABELS: Record<PointTxnType, string> = {
  EARN: 'ได้รับแต้ม', REDEEM: 'แลกของรางวัล',
  TRANSFER_IN: 'รับโอนแต้ม', TRANSFER_OUT: 'โอนแต้มออก', ADJUST: 'ปรับแต้ม',
}
const TIER_NEXT_THRESHOLD: Record<MemberTier, number | null> = {
  SILVER: 1000, GOLD: 5000, PLATINUM: null,
}

interface Transaction {
  id: string
  type: PointTxnType
  points: number
  balanceAfter: number
  note: string | null
  createdAt: Date
}
interface JobRow {
  id: string; jobNo: string; date: string; totalPrice: number; status: string; licensePlate: string
}
interface Member {
  id: string; name: string; phone: string; pointsBalance: number; tier: MemberTier
  transactions: Transaction[]; jobs: JobRow[]
}

export function MemberDetail({ member, canManagePoints }: { member: Member; canManagePoints: boolean }) {
  const router = useRouter()
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [redeemOpen, setRedeemOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [adjustForm] = Form.useForm()
  const [transferForm] = Form.useForm()
  const [redeemForm] = Form.useForm()

  const [rewards, setRewards] = useState<{ id: string; name: string; pointsCost: number }[]>([])
  const [memberOptions, setMemberOptions] = useState<{ id: string; name: string; phone: string }[]>([])

  async function loadRewards() {
    const res = await fetch('/api/admin/rewards')
    const data = await res.json()
    setRewards(Array.isArray(data) ? data.filter((r: { isActive: boolean }) => r.isActive) : [])
  }

  async function searchMembers(phone: string) {
    if (!phone.trim()) { setMemberOptions([]); return }
    const res = await fetch(`/api/members?search=${encodeURIComponent(phone)}`)
    const data = await res.json()
    setMemberOptions(Array.isArray(data) ? data.filter((m: { id: string }) => m.id !== member.id) : [])
  }

  async function submitAdjust(values: { points: number; note?: string }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/members/${member.id}/adjust`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setAdjustOpen(false); adjustForm.resetFields(); router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally { setLoading(false) }
  }

  async function submitTransfer(values: { toMemberId: string; points: number }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch('/api/members/transfer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromMemberId: member.id, toMemberId: values.toMemberId, points: values.points }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setTransferOpen(false); transferForm.resetFields(); router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally { setLoading(false) }
  }

  async function submitRedeem(values: { rewardId: string }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/members/${member.id}/redeem`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setRedeemOpen(false); redeemForm.resetFields(); router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally { setLoading(false) }
  }

  const nextThreshold = TIER_NEXT_THRESHOLD[member.tier]
  const progressPercent = nextThreshold ? Math.min(100, (member.pointsBalance / nextThreshold) * 100) : 100

  return (
    <div style={{ padding: '1.5rem 2rem', maxWidth: 720 }}>
      <Title level={4}>{member.name}</Title>
      {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 16 }} closable onClose={() => setError(null)} />}

      <Card style={{ marginBottom: 24 }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="เบอร์โทร">{member.phone}</Descriptions.Item>
          <Descriptions.Item label="แต้มคงเหลือ">{member.pointsBalance}</Descriptions.Item>
          <Descriptions.Item label="ระดับ">
            <Tag color={TIER_COLORS[member.tier]}>{TIER_LABELS[member.tier]}</Tag>
          </Descriptions.Item>
        </Descriptions>
        {nextThreshold && (
          <Progress percent={progressPercent} format={() => `${member.pointsBalance}/${nextThreshold}`} />
        )}

        {canManagePoints && (
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <Button onClick={() => setAdjustOpen(true)}>ปรับแต้ม</Button>
            <Button onClick={() => { setTransferOpen(true); setMemberOptions([]) }}>โอนแต้ม</Button>
            <Button type="primary" onClick={() => { setRedeemOpen(true); loadRewards() }}>แลกของรางวัล</Button>
          </div>
        )}
      </Card>

      <Card title="ประวัติแต้ม" style={{ marginBottom: 24 }}>
        <Table
          dataSource={member.transactions}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: 'ประเภท', dataIndex: 'type', key: 'type', render: (t: PointTxnType) => TXN_LABELS[t] },
            { title: 'แต้ม', dataIndex: 'points', key: 'points' },
            { title: 'คงเหลือ', dataIndex: 'balanceAfter', key: 'balanceAfter' },
            { title: 'หมายเหตุ', dataIndex: 'note', key: 'note' },
            { title: 'วันที่', dataIndex: 'createdAt', key: 'createdAt', render: (d: string) => new Date(d).toLocaleString('th-TH') },
          ]}
        />
      </Card>

      <Card title="ประวัติการซ่อม">
        <Table
          dataSource={member.jobs}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: 'เลขงาน', dataIndex: 'jobNo', key: 'jobNo' },
            { title: 'ทะเบียนรถ', dataIndex: 'licensePlate', key: 'licensePlate' },
            { title: 'ราคา', dataIndex: 'totalPrice', key: 'totalPrice' },
            { title: 'สถานะ', dataIndex: 'status', key: 'status' },
          ]}
        />
      </Card>

      <Modal title="ปรับแต้ม" open={adjustOpen} onCancel={() => setAdjustOpen(false)} footer={null}>
        <Form form={adjustForm} layout="vertical" onFinish={submitAdjust}>
          <Form.Item label="จำนวนแต้ม (ติดลบได้)" name="points" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="หมายเหตุ" name="note">
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>บันทึก</Button>
        </Form>
      </Modal>

      <Modal title="โอนแต้ม" open={transferOpen} onCancel={() => setTransferOpen(false)} footer={null}>
        <Form form={transferForm} layout="vertical" onFinish={submitTransfer}>
          <Form.Item label="โอนให้สมาชิก (ค้นหาเบอร์โทร)" name="toMemberId" rules={[{ required: true }]}>
            <Select
              showSearch
              filterOption={false}
              onSearch={searchMembers}
              options={memberOptions.map(m => ({ value: m.id, label: `${m.name} (${m.phone})` }))}
              notFoundContent={null}
            />
          </Form.Item>
          <Form.Item label="จำนวนแต้ม" name="points" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} min={1} max={member.pointsBalance} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>โอนแต้ม</Button>
        </Form>
      </Modal>

      <Modal title="แลกของรางวัล" open={redeemOpen} onCancel={() => setRedeemOpen(false)} footer={null}>
        <Form form={redeemForm} layout="vertical" onFinish={submitRedeem}>
          <Form.Item label="ของรางวัล" name="rewardId" rules={[{ required: true }]}>
            <Select options={rewards.map(r => ({ value: r.id, label: `${r.name} (${r.pointsCost} แต้ม)` }))} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>แลก</Button>
        </Form>
      </Modal>
    </div>
  )
}

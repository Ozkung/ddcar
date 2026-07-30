'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Table, Tag, Button, Typography, Space, Input } from 'antd'
import { GiftOutlined } from '@ant-design/icons'
import type { MemberTier } from '@prisma/client'

const { Title } = Typography

const TIER_LABELS: Record<MemberTier, string> = {
  SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum',
}
const TIER_COLORS: Record<MemberTier, string> = {
  SILVER: 'default', GOLD: 'gold', PLATINUM: 'purple',
}

interface Member {
  id: string
  name: string
  phone: string
  pointsBalance: number
  tier: MemberTier
  createdAt: Date
}

export function MembersTable({ members }: { members: Member[] }) {
  const [search, setSearch] = useState('')

  const filtered = members.filter(m =>
    m.name.includes(search) || m.phone.includes(search)
  )

  const columns = [
    { title: 'ชื่อ', dataIndex: 'name', key: 'name' },
    { title: 'เบอร์โทร', dataIndex: 'phone', key: 'phone' },
    { title: 'แต้มคงเหลือ', dataIndex: 'pointsBalance', key: 'pointsBalance' },
    {
      title: 'ระดับ', dataIndex: 'tier', key: 'tier',
      render: (tier: MemberTier) => <Tag color={TIER_COLORS[tier]}>{TIER_LABELS[tier]}</Tag>,
    },
    {
      title: '', key: 'actions',
      render: (_: unknown, record: Member) => (
        <Link href={`/admin/members/${record.id}`}>
          <Button size="small">ดูรายละเอียด</Button>
        </Link>
      ),
    },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>สมาชิก</Title>
        <Space>
          <Link href="/admin/rewards">
            <Button icon={<GiftOutlined />}>ของรางวัล</Button>
          </Link>
        </Space>
      </div>
      <Input.Search
        placeholder="ค้นหาชื่อหรือเบอร์โทร"
        allowClear
        style={{ marginBottom: 16, maxWidth: 320 }}
        onChange={e => setSearch(e.target.value)}
      />
      <Table dataSource={filtered} columns={columns} rowKey="id" pagination={false} />
    </div>
  )
}

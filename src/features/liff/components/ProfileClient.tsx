'use client'

import { Card, Descriptions, Typography } from 'antd'
import { useLiffSession } from './LiffSessionProvider'

export default function ProfileClient({ shopCode }: { shopCode?: string }) {
  const { session, ready } = useLiffSession()
  const profile = session?.shopCode === shopCode ? session : null
  return <Card style={{ borderRadius: 16 }}>
    <Typography.Title level={3} style={{ marginTop: 0 }}>ข้อมูลส่วนตัว</Typography.Title>
    {ready && profile ? <Descriptions column={1} items={[
      { key: 'firstName', label: 'ชื่อ', children: profile.firstName || '—' },
      { key: 'lastName', label: 'นามสกุล', children: profile.lastName || '—' },
      { key: 'birthDate', label: 'วันเกิด', children: profile.birthDate || '—' },
      { key: 'email', label: 'อีเมล', children: profile.email || '—' },
      { key: 'phone', label: 'เบอร์โทรศัพท์', children: profile.phone },
    ]} /> : <Typography.Text type="secondary">กรุณาลงทะเบียนข้อมูลส่วนตัวก่อน</Typography.Text>}
  </Card>
}

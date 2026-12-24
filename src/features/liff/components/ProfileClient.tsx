'use client'

import { Alert, Card, Descriptions, Spin, Typography } from 'antd'
import { useLiffSession } from './LiffSessionProvider'

export default function ProfileClient({ shopCode }: { shopCode?: string }) {
  const { session, ready, error } = useLiffSession()
  const profile = session && session.profile.shopCode === shopCode ? session.profile : null
  return <Card style={{ borderRadius: 16 }}>
    <Typography.Title level={3} style={{ marginTop: 0 }}>ข้อมูลส่วนตัว</Typography.Title>
    {!ready && <div style={{ padding: '16px 0' }}><Spin /> <Typography.Text type="secondary" style={{ marginLeft: 8 }}>กำลังเชื่อมต่อ LINE…</Typography.Text></div>}
    {ready && error && <Alert type="error" showIcon message={error} />}
    {ready && !error && (profile ? <Descriptions column={1} items={[
      { key: 'firstName', label: 'ชื่อ', children: profile.firstName || '—' },
      { key: 'lastName', label: 'นามสกุล', children: profile.lastName || '—' },
      { key: 'birthDate', label: 'วันเกิด', children: profile.birthDate || '—' },
      { key: 'email', label: 'อีเมล', children: profile.email || '—' },
      { key: 'phone', label: 'เบอร์โทรศัพท์', children: profile.phone },
    ]} /> : <Typography.Text type="secondary">กรุณาลงทะเบียนข้อมูลส่วนตัวก่อน</Typography.Text>)}
  </Card>
}

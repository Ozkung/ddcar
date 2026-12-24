'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Button, Descriptions, Form, Input, InputNumber, message, Modal, Popconfirm,
  Progress, Select, Space, Table, Tabs, Tag, Typography,
} from 'antd'

const { Title, Text } = Typography

type CrmRow = Record<string, any>

interface Detail {
  member: CrmRow
  vehicles: CrmRow[]
  leads: CrmRow[]
  deals: CrmRow[]
  quotations: CrmRow[]
  activities: CrmRow[]
  jobs: CrmRow[]
  transactions: CrmRow[]
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด')
  return data
}

const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST']
const DEAL_STAGES = ['OPEN', 'QUOTED', 'NEGOTIATING', 'WON', 'LOST']
const QUOTATION_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']
const ACTIVITY_TYPES = ['NOTE', 'CALL', 'LINE', 'FOLLOW_UP', 'APPOINTMENT', 'STATUS_CHANGE', 'VEHICLE_TRANSFER', 'SYSTEM']
const MEMBER_SOURCES = ['WALK_IN', 'LINE_LIFF', 'PHONE', 'OTHER']
const TIER_LABELS: Record<string, string> = { SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum' }
const TIER_COLORS: Record<string, string> = { SILVER: 'default', GOLD: 'gold', PLATINUM: 'purple' }
const TIER_NEXT_THRESHOLD: Record<string, number | null> = { SILVER: 1000, GOLD: 5000, PLATINUM: null }
const TXN_LABELS: Record<string, string> = {
  EARN: 'ได้รับแต้ม', REDEEM: 'แลกของรางวัล',
  TRANSFER_IN: 'รับโอนแต้ม', TRANSFER_OUT: 'โอนแต้มออก', ADJUST: 'ปรับแต้ม',
}

export function Customer360({ memberId, canManage, canManagePoints }: { memberId: string; canManage: boolean; canManagePoints: boolean }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(false)
  const [vehicleOpen, setVehicleOpen] = useState(false)
  const [transferTarget, setTransferTarget] = useState<CrmRow | null>(null)
  const [customerOptions, setCustomerOptions] = useState<{ label: string; value: string }[]>([])
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [pointsTransferOpen, setPointsTransferOpen] = useState(false)
  const [redeemOpen, setRedeemOpen] = useState(false)
  const [pointsLoading, setPointsLoading] = useState(false)
  const [rewards, setRewards] = useState<CrmRow[]>([])
  const [pointMemberOptions, setPointMemberOptions] = useState<{ label: string; value: string }[]>([])
  const [vehicleForm] = Form.useForm()
  const [transferForm] = Form.useForm()
  const [adjustForm] = Form.useForm()
  const [pointsTransferForm] = Form.useForm()
  const [redeemForm] = Form.useForm()
  const [activityForm] = Form.useForm()
  const [leadForm] = Form.useForm()
  const [dealForm] = Form.useForm()
  const [quoteForm] = Form.useForm()

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api(`/api/crm/customers/${memberId}`)
      setDetail(data)
    } catch (error: any) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }, [memberId])

  useEffect(() => { void reload() }, [reload])

  const openTransfer = async (vehicle: CrmRow) => {
    setTransferTarget(vehicle)
    transferForm.resetFields()
    try {
      const customers = await api('/api/crm/customers?search=')
      setCustomerOptions((Array.isArray(customers) ? customers : []).map((item: CrmRow) => ({ label: `${item.name} • ${item.phone}`, value: item.id })))
    } catch (error: any) {
      message.error(error.message)
    }
  }

  const submitVehicle = async (values: any) => {
    try {
      await api('/api/crm/vehicles', { method: 'POST', body: JSON.stringify({ ...values, memberId, year: values.year ? Number(values.year) : null }) })
      message.success('เพิ่มรถเรียบร้อย')
      vehicleForm.resetFields()
      setVehicleOpen(false)
      await reload()
    } catch (error: any) { message.error(error.message) }
  }

  const submitTransfer = async (values: any) => {
    if (!transferTarget) return
    try {
      await api(`/api/crm/vehicles/${transferTarget.id}/transfer`, { method: 'POST', body: JSON.stringify(values) })
      message.success('โอนเจ้าของรถเรียบร้อย')
      setTransferTarget(null)
      await reload()
    } catch (error: any) { message.error(error.message) }
  }

  const removeVehicle = async (vehicle: CrmRow) => {
    try {
      await api(`/api/crm/vehicles/${vehicle.id}`, { method: 'DELETE' })
      message.success('ลบรถเรียบร้อย')
      await reload()
    } catch (error: any) { message.error(error.message) }
  }

  const submitActivity = async (values: any) => {
    try {
      await api('/api/crm/activities', { method: 'POST', body: JSON.stringify({ ...values, memberId }) })
      message.success('บันทึกกิจกรรมเรียบร้อย')
      activityForm.resetFields()
      await reload()
    } catch (error: any) { message.error(error.message) }
  }

  const submitLead = async (values: any) => {
    try { await api('/api/crm/leads', { method: 'POST', body: JSON.stringify({ ...values, memberId }) }); message.success('สร้าง Lead เรียบร้อย'); leadForm.resetFields(); await reload() } catch (error: any) { message.error(error.message) }
  }
  const submitDeal = async (values: any) => {
    try { await api('/api/crm/deals', { method: 'POST', body: JSON.stringify({ ...values, memberId }) }); message.success('สร้าง Deal เรียบร้อย'); dealForm.resetFields(); await reload() } catch (error: any) { message.error(error.message) }
  }
  const submitQuote = async (values: any) => {
    try {
      const items = (values.items || []).filter((item: any) => item && item.description).map((item: any) => ({ description: item.description, qty: Number(item.qty || 0), unitPrice: Number(item.unitPrice || 0) }))
      await api('/api/crm/quotations', { method: 'POST', body: JSON.stringify({ memberId, vehicleId: values.vehicleId, dealId: values.dealId, note: values.note, discount: Number(values.discount || 0), items }) })
      message.success('สร้างใบเสนอราคาเรียบร้อย')
      quoteForm.resetFields()
      await reload()
    } catch (error: any) { message.error(error.message) }
  }
  const patchRow = async (path: string, body: Record<string, unknown>) => {
    try { await api(path, { method: 'PATCH', body: JSON.stringify(body) }); message.success('อัปเดตเรียบร้อย'); await reload() } catch (error: any) { message.error(error.message) }
  }

  const loadRewards = async () => {
    try {
      const data = await api('/api/admin/rewards')
      setRewards((Array.isArray(data) ? data : []).filter((r: CrmRow) => r.isActive))
    } catch (error: any) { message.error(error.message) }
  }

  const searchPointMembers = async (phone: string) => {
    if (!phone.trim()) { setPointMemberOptions([]); return }
    try {
      const data = await api(`/api/members?search=${encodeURIComponent(phone)}`)
      setPointMemberOptions((Array.isArray(data) ? data : [])
        .filter((m: CrmRow) => m.id !== memberId)
        .map((m: CrmRow) => ({ label: `${m.name} (${m.phone})`, value: m.id })))
    } catch (error: any) { message.error(error.message) }
  }

  const runPointsAction = async (path: string, body: Record<string, unknown>, close: () => void, form: ReturnType<typeof Form.useForm>[0], successText: string) => {
    setPointsLoading(true)
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body) })
      message.success(successText)
      close()
      form.resetFields()
      await reload()
    } catch (error: any) { message.error(error.message) } finally { setPointsLoading(false) }
  }

  if (!detail) return <div style={{ padding: 32 }}><Text>{loading ? 'กำลังโหลด...' : 'ไม่พบข้อมูลลูกค้า'}</Text></div>
  const { member, vehicles, leads, deals, quotations, activities, jobs, transactions } = detail
  const nextThreshold = TIER_NEXT_THRESHOLD[member.tier]
  const progressPercent = nextThreshold ? Math.min(100, (Number(member.pointsBalance) / nextThreshold) * 100) : 100
  const vehicleOptions = vehicles.filter((v: CrmRow) => v.identityType === 'REAL_VIN').map((v: CrmRow) => ({ label: `${v.plateRaw || v.vehicleKey} • ${v.vin || ''}`, value: v.id }))
  const dealOptions = deals.map((d: CrmRow) => ({ label: d.title, value: d.id }))

  const vehicleColumns = [
    { title: 'ทะเบียน', dataIndex: 'plateRaw', key: 'plateRaw', render: (value: string | null, row: CrmRow) => value || row.vehicleKey },
    { title: 'VIN', dataIndex: 'vin', key: 'vin', render: (value: string | null) => value || <Tag>placeholder</Tag> },
    { title: 'ยี่ห้อ/รุ่น', key: 'brand', render: (_: unknown, row: CrmRow) => [row.brand, row.model].filter(Boolean).join(' ') || '-' },
    { title: 'เจ้าของปัจจุบัน', dataIndex: ['currentOwner', 'name'], key: 'owner', render: (value: string | null) => value || '-' },
    { title: '', key: 'actions', render: (_: unknown, row: CrmRow) => canManage ? (
      <Space>
        <Button size="small" onClick={() => void openTransfer(row)}>โอน</Button>
        <Popconfirm title="ลบรถคันนี้?" onConfirm={() => void removeVehicle(row)}><Button size="small" danger>ลบ</Button></Popconfirm>
      </Space>
    ) : null },
  ]
  const activityColumns = [
    { title: 'ประเภท', dataIndex: 'type', key: 'type' },
    { title: 'รายละเอียด', dataIndex: 'body', key: 'body' },
    { title: 'เวลา', dataIndex: 'createdAt', key: 'createdAt', render: (value: string) => new Date(value).toLocaleString('th-TH') },
  ]
  const leadColumns = [
    { title: 'ชื่อ Lead', dataIndex: 'title', key: 'title' },
    { title: 'สถานะ', dataIndex: 'status', key: 'status', render: (value: string, row: CrmRow) => canManage ? <Select value={value} size="small" style={{ width: 140 }} options={LEAD_STATUSES.map(s => ({ label: s, value: s }))} onChange={next => void patchRow(`/api/crm/leads/${row.id}`, { status: next })} /> : value },
    { title: 'แหล่งที่มา', dataIndex: 'source', key: 'source' },
  ]
  const dealColumns = [
    { title: 'ชื่อ Deal', dataIndex: 'title', key: 'title' },
    { title: 'ขั้นตอน', dataIndex: 'stage', key: 'stage', render: (value: string, row: CrmRow) => canManage ? <Select value={value} size="small" style={{ width: 150 }} options={DEAL_STAGES.map(s => ({ label: s, value: s }))} onChange={next => void patchRow(`/api/crm/deals/${row.id}`, { stage: next })} /> : value },
    { title: 'มูลค่าคาดหวัง', dataIndex: 'expectedAmount', key: 'expectedAmount', render: (value: any) => value ?? '-' },
  ]
  const quoteColumns = [
    { title: 'เลขที่', dataIndex: 'quoteNo', key: 'quoteNo' },
    { title: 'รถ', dataIndex: ['vehicle', 'plateRaw'], key: 'vehicle' },
    { title: 'ยอดรวม', dataIndex: 'total', key: 'total' },
    { title: 'สถานะ', dataIndex: 'status', key: 'status', render: (value: string, row: CrmRow) => canManage ? <Select value={value} size="small" style={{ width: 150 }} options={QUOTATION_STATUSES.map(s => ({ label: s, value: s }))} onChange={next => void patchRow(`/api/crm/quotations/${row.id}`, { status: next })} /> : value },
  ]
  const jobColumns = [
    { title: 'เลขงาน', dataIndex: 'jobNo', key: 'jobNo' },
    { title: 'ทะเบียนรถ', dataIndex: 'licensePlate', key: 'licensePlate', render: (value: string | null) => value || '-' },
    { title: 'วันที่', dataIndex: 'date', key: 'date' },
    { title: 'สถานะ', dataIndex: 'status', key: 'status' },
    { title: 'ยอด', dataIndex: 'totalPrice', key: 'totalPrice' },
  ]
  const transactionColumns = [
    { title: 'ประเภท', dataIndex: 'type', key: 'type', render: (value: string) => TXN_LABELS[value] || value },
    { title: 'แต้ม', dataIndex: 'points', key: 'points' },
    { title: 'คงเหลือ', dataIndex: 'balanceAfter', key: 'balanceAfter' },
    { title: 'หมายเหตุ', dataIndex: 'note', key: 'note', render: (value: string | null) => value || '-' },
    { title: 'วันที่', dataIndex: 'createdAt', key: 'createdAt', render: (value: string) => new Date(value).toLocaleString('th-TH') },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>{member.name} • CRM 360</Title>
        <Button onClick={() => void reload()} loading={loading}>รีเฟรช</Button>
      </div>

      <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 3 }} style={{ marginBottom: 24 }}>
        <Descriptions.Item label="เบอร์โทร">{member.phone}</Descriptions.Item>
        <Descriptions.Item label="อีเมล">{member.email || '-'}</Descriptions.Item>
        <Descriptions.Item label="LINE">{member.lineUserId ? <Tag color="green">{member.lineUserId}</Tag> : 'ยังไม่ผูก'}</Descriptions.Item>
        <Descriptions.Item label="สถานะ">{member.status}</Descriptions.Item>
        <Descriptions.Item label="แหล่งที่มา">{member.source}</Descriptions.Item>
        <Descriptions.Item label="แต้ม">
          <Space wrap>
            <Text strong>{member.pointsBalance}</Text>
            <Tag color={TIER_COLORS[member.tier] || 'default'}>{TIER_LABELS[member.tier] || member.tier}</Tag>
          </Space>
        </Descriptions.Item>
      </Descriptions>

      {canManagePoints && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          {nextThreshold ? (
            <Progress percent={progressPercent} format={() => `${member.pointsBalance}/${nextThreshold}`} style={{ maxWidth: 320, flex: 1, minWidth: 180 }} />
          ) : <span />}
          <Space wrap>
            <Button onClick={() => setAdjustOpen(true)}>ปรับแต้ม</Button>
            <Button onClick={() => { setPointMemberOptions([]); pointsTransferForm.resetFields(); setPointsTransferOpen(true) }}>โอนแต้ม</Button>
            <Button type="primary" onClick={() => { redeemForm.resetFields(); setRedeemOpen(true); void loadRewards() }}>แลกของรางวัล</Button>
          </Space>
        </div>
      )}

      <Tabs items={[
        { key: 'vehicles', label: `รถ (${vehicles.length})`, children: (<>
          {canManage && <Button type="primary" style={{ marginBottom: 12 }} onClick={() => setVehicleOpen(true)}>เพิ่มรถ</Button>}
          <Table dataSource={vehicles} columns={vehicleColumns as any} rowKey="id" pagination={false} size="small" />
        </>) },
        { key: 'activities', label: `กิจกรรม (${activities.length})`, children: (<>
          {canManage && (
            <Form form={activityForm} layout="vertical" onFinish={submitActivity} style={{ maxWidth: 640, marginBottom: 20 }}>
              <Form.Item name="type" label="ประเภท" initialValue="NOTE"><Select options={ACTIVITY_TYPES.map(t => ({ label: t, value: t }))} /></Form.Item>
              <Form.Item name="body" label="รายละเอียด" rules={[{ required: true }]}><Input.TextArea rows={3} /></Form.Item>
              <Form.Item name="dueAt" label="กำหนดเวลา (ไม่บังคับ)"><Input placeholder="YYYY-MM-DDTHH:mm" /></Form.Item>
              <Button type="primary" htmlType="submit">บันทึกกิจกรรม</Button>
            </Form>
          )}
          <Table dataSource={activities} columns={activityColumns as any} rowKey="id" pagination={false} size="small" />
        </>) },
        { key: 'leads', label: `Lead (${leads.length})`, children: (<>
          {canManage && (
            <Form form={leadForm} layout="vertical" onFinish={submitLead} style={{ maxWidth: 640, marginBottom: 20 }}>
              <Form.Item name="title" label="ชื่อ Lead" rules={[{ required: true }]}><Input /></Form.Item>
              <Space style={{ width: '100%' }}>
                <Form.Item name="source" label="แหล่งที่มา" initialValue="OTHER" style={{ width: 200 }}><Select options={MEMBER_SOURCES.map(s => ({ label: s, value: s }))} /></Form.Item>
                <Form.Item name="status" label="สถานะ" initialValue="NEW" style={{ width: 200 }}><Select options={LEAD_STATUSES.map(s => ({ label: s, value: s }))} /></Form.Item>
              </Space>
              <Form.Item name="note" label="หมายเหตุ"><Input.TextArea rows={2} /></Form.Item>
              <Button type="primary" htmlType="submit">สร้าง Lead</Button>
            </Form>
          )}
          <Table dataSource={leads} columns={leadColumns as any} rowKey="id" pagination={false} size="small" />
        </>) },
        { key: 'deals', label: `Deal (${deals.length})`, children: (<>
          {canManage && (
            <Form form={dealForm} layout="vertical" onFinish={submitDeal} style={{ maxWidth: 640, marginBottom: 20 }}>
              <Form.Item name="title" label="ชื่อ Deal" rules={[{ required: true }]}><Input /></Form.Item>
              <Space style={{ width: '100%' }}>
                <Form.Item name="stage" label="ขั้นตอน" initialValue="OPEN" style={{ width: 200 }}><Select options={DEAL_STAGES.map(s => ({ label: s, value: s }))} /></Form.Item>
                <Form.Item name="expectedAmount" label="มูลค่าคาดหวัง" style={{ width: 200 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
              </Space>
              <Form.Item name="vehicleId" label="รถ (ไม่บังคับ)"><Select allowClear options={vehicleOptions} /></Form.Item>
              <Form.Item name="note" label="หมายเหตุ"><Input.TextArea rows={2} /></Form.Item>
              <Button type="primary" htmlType="submit">สร้าง Deal</Button>
            </Form>
          )}
          <Table dataSource={deals} columns={dealColumns as any} rowKey="id" pagination={false} size="small" />
        </>) },
        { key: 'quotations', label: `ใบเสนอราคา (${quotations.length})`, children: (<>
          {canManage && (
            <Form form={quoteForm} layout="vertical" onFinish={submitQuote} style={{ maxWidth: 760, marginBottom: 20 }} initialValues={{ items: [{ qty: 1, unitPrice: 0 }], discount: 0 }}>
              <Form.Item name="vehicleId" label="รถ (ต้องมี VIN จริง)" rules={[{ required: true }]}><Select options={vehicleOptions} placeholder="เลือกรถ" /></Form.Item>
              <Form.Item name="dealId" label="Deal (ไม่บังคับ)"><Select allowClear options={dealOptions} /></Form.Item>
              <Form.List name="items">{(fields, { add, remove }) => (<>
                {fields.map(field => (<Space key={field.key} align="baseline">
                  <Form.Item {...field} name={[field.name, 'description']} rules={[{ required: true }]}><Input placeholder="รายละเอียด" /></Form.Item>
                  <Form.Item {...field} name={[field.name, 'qty']}><InputNumber min={0} placeholder="จำนวน" /></Form.Item>
                  <Form.Item {...field} name={[field.name, 'unitPrice']}><InputNumber min={0} placeholder="ราคา/หน่วย" /></Form.Item>
                  <Button type="link" danger onClick={() => remove(field.name)}>ลบ</Button>
                </Space>))}
                <Button type="dashed" block onClick={() => add({ qty: 1, unitPrice: 0 })}>เพิ่มรายการ</Button>
              </>)}</Form.List>
              <Form.Item name="discount" label="ส่วนลด"><InputNumber min={0} style={{ width: 200 }} /></Form.Item>
              <Form.Item name="note" label="หมายเหตุ"><Input.TextArea rows={2} /></Form.Item>
              <Button type="primary" htmlType="submit">สร้างใบเสนอราคา</Button>
            </Form>
          )}
          <Table dataSource={quotations} columns={quoteColumns as any} rowKey="id" pagination={false} size="small" />
        </>) },
        { key: 'points', label: `ประวัติแต้ม (${transactions.length})`, children: <Table dataSource={transactions} columns={transactionColumns as any} rowKey="id" pagination={false} size="small" /> },
        { key: 'jobs', label: `งานบริการ (${jobs.length})`, children: <Table dataSource={jobs} columns={jobColumns as any} rowKey="id" pagination={false} size="small" /> },
      ]} />

      <Modal title="เพิ่มรถให้ลูกค้า" open={vehicleOpen} onCancel={() => setVehicleOpen(false)} onOk={() => vehicleForm.submit()} okText="บันทึก" cancelText="ยกเลิก">
        <Form form={vehicleForm} layout="vertical" onFinish={submitVehicle}>
          <Form.Item name="plateRaw" label="ทะเบียนรถ"><Input placeholder="เช่น กข 1234" /></Form.Item>
          <Form.Item name="vin" label="เลขตัวถัง (VIN)" extra="ต้องมี VIN จริงก่อนออกใบงาน/ใบเสนอราคา"><Input /></Form.Item>
          <Space style={{ width: '100%' }}>
            <Form.Item name="brand" label="ยี่ห้อ" style={{ width: 180 }}><Input /></Form.Item>
            <Form.Item name="model" label="รุ่น" style={{ width: 180 }}><Input /></Form.Item>
            <Form.Item name="year" label="ปี" style={{ width: 120 }}><InputNumber min={1900} max={2100} /></Form.Item>
          </Space>
        </Form>
      </Modal>

      <Modal title="โอนเจ้าของรถ" open={!!transferTarget} onCancel={() => setTransferTarget(null)} onOk={() => transferForm.submit()} okText="โอน" cancelText="ยกเลิก">
        <Form form={transferForm} layout="vertical" onFinish={submitTransfer}>
          <Form.Item name="toMemberId" label="ลูกค้าปลายทาง" rules={[{ required: true }]}>
            <Select showSearch options={customerOptions} filterOption={(input, option) => String(option?.label || '').toLowerCase().includes(input.toLowerCase())} placeholder="ค้นหาลูกค้า" />
          </Form.Item>
          <Form.Item name="note" label="หมายเหตุ"><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>

      <Modal title="ปรับแต้ม" open={adjustOpen} onCancel={() => setAdjustOpen(false)} footer={null}>
        <Form form={adjustForm} layout="vertical" onFinish={values => void runPointsAction(`/api/members/${memberId}/adjust`, values, () => setAdjustOpen(false), adjustForm, 'ปรับแต้มเรียบร้อย')}>
          <Form.Item label="จำนวนแต้ม (ติดลบได้)" name="points" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Form.Item label="หมายเหตุ" name="note"><Input /></Form.Item>
          <Button type="primary" htmlType="submit" loading={pointsLoading}>บันทึก</Button>
        </Form>
      </Modal>

      <Modal title="โอนแต้ม" open={pointsTransferOpen} onCancel={() => setPointsTransferOpen(false)} footer={null}>
        <Form form={pointsTransferForm} layout="vertical" onFinish={values => void runPointsAction('/api/members/transfer', { fromMemberId: memberId, ...values }, () => setPointsTransferOpen(false), pointsTransferForm, 'โอนแต้มเรียบร้อย')}>
          <Form.Item label="โอนให้ลูกค้า (ค้นหาเบอร์โทร)" name="toMemberId" rules={[{ required: true }]}>
            <Select showSearch filterOption={false} onSearch={searchPointMembers} options={pointMemberOptions} notFoundContent={null} placeholder="ค้นหาเบอร์โทร" />
          </Form.Item>
          <Form.Item label="จำนวนแต้ม" name="points" rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} min={1} max={Number(member.pointsBalance)} /></Form.Item>
          <Button type="primary" htmlType="submit" loading={pointsLoading}>โอนแต้ม</Button>
        </Form>
      </Modal>

      <Modal title="แลกของรางวัล" open={redeemOpen} onCancel={() => setRedeemOpen(false)} footer={null}>
        <Form form={redeemForm} layout="vertical" onFinish={values => void runPointsAction(`/api/members/${memberId}/redeem`, values, () => setRedeemOpen(false), redeemForm, 'แลกรางวัลเรียบร้อย')}>
          <Form.Item label="ของรางวัล" name="rewardId" rules={[{ required: true }]}>
            <Select options={rewards.map(r => ({ value: r.id, label: `${r.name} (${r.pointsCost} แต้ม)` }))} placeholder="เลือกของรางวัล" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={pointsLoading}>แลก</Button>
        </Form>
      </Modal>
    </div>
  )
}

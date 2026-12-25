'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  Form, Input, InputNumber, Select, Checkbox, AutoComplete,
  DatePicker, TimePicker, Button, Typography,
  Space, Divider, message, Spin, Card, Alert,
} from 'antd'
import { SaveOutlined, ArrowLeftOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons'
import { ArrowDownToLine, Pencil } from 'lucide-react'
import dayjs from 'dayjs'
import { JOB_STATUS, SELECTABLE_STATUSES } from '../job-status'
import { statusEffect } from './report-shared'

const { Title, Text } = Typography
const { TextArea } = Input

const SYMPTOMS = [
  'ระบบเครื่องยนต์', 'ระบบส่งกำลัง', 'ระบบช่วงล่าง', 'ระบบปรับอากาศ', 'ระบบเบรค',
]

interface Tech { id: string; name: string }
interface StockItem { id: string; name: string; unit: string; availableQty: number; category: string }
interface PartRow { stockItemId: string; quantity: number; stockItem?: { name: string; unit: string } }
interface MemberOption { id: string; name: string; phone: string }

interface EditFormProps {
  isDestinationShop?: boolean
  fromShopName?: string
}

/**
 * Everything on a job is editable here, whatever its status; the API moves
 * stock and points to match. The only read-only view is the destination shop
 * of a transfer, which owns the work but not the customer's details.
 */
export default function EditForm({ isDestinationShop = false, fromShopName = '' }: EditFormProps) {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [form] = Form.useForm()
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [jobNo, setJobNo]       = useState('')
  const [currentStatus, setCurrentStatus] = useState('')
  const [techs, setTechs]       = useState<Tech[]>([])
  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [parts, setParts]       = useState<PartRow[]>([])
  // CRM link. `memberTouched` keeps an untouched link out of the payload so a
  // plain text edit never re-runs the vehicle matching.
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberLabel, setMemberLabel] = useState<string | null>(null)
  const [memberTouched, setMemberTouched] = useState(false)
  const [memberOptions, setMemberOptions] = useState<MemberOption[]>([])
  const [hasVehicle, setHasVehicle] = useState(true)
  const watchedStatus = Form.useWatch('status', form)

  useEffect(() => {
    Promise.all([
      fetch(`/api/jobs/${id}`).then(r => r.ok ? r.json() : Promise.reject()),
      fetch('/api/users/techs').then(r => r.json()),
      fetch('/api/stock?available=true').then(r => r.json()),
    ])
      .then(([job, techList, stockList]) => {
        setJobNo(job.jobNo)
        setTechs(techList)
        setStockItems(stockList)
        setCurrentStatus(job.status)
        setParts(isDestinationShop ? [] : (job.jobParts ?? []))
        setMemberId(job.memberId ?? null)
        setHasVehicle(Boolean(job.vehicleId))
        if (job.memberId) {
          fetch(`/api/members/${job.memberId}`).then(r => r.ok ? r.json() : null)
            .then(m => { if (m?.name) setMemberLabel(`${m.name} (${m.phone})`) })
            .catch(() => {})
        }
        form.setFieldsValue({
          date:         dayjs(job.date, 'YYYY-MM-DD'),
          time:         dayjs(job.time, 'HH:mm'),
          customerName: job.customerName,
          phone:        job.phone,
          licensePlate: job.licensePlate,
          odometer:     job.odometer,
          symptoms:     job.symptoms,
          notes:        job.notes ?? '',
          cause:        job.cause,
          totalPrice:   job.totalPrice,
          status:       job.status,
          assignedTo:   job.assignedTo ?? undefined,
        })
      })
      .catch(() => message.error('โหลดข้อมูลไม่สำเร็จ'))
      .finally(() => setLoading(false))
  }, [id, form, isDestinationShop])

  function updatePart(index: number, field: keyof PartRow, value: string | number) {
    setParts(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p))
  }

  async function searchMembers(text: string) {
    if (!text.trim()) { setMemberOptions([]); return }
    try {
      const res = await fetch(`/api/members?search=${encodeURIComponent(text)}`)
      const data = await res.json()
      setMemberOptions(Array.isArray(data) ? data : [])
    } catch {
      setMemberOptions([])
    }
  }

  function selectMember(selectedId: string) {
    const found = memberOptions.find(m => m.id === selectedId)
    if (!found) return
    setMemberId(found.id)
    setMemberLabel(`${found.name} (${found.phone})`)
    setMemberTouched(true)
    form.setFieldsValue({ customerName: found.name, phone: found.phone })
  }

  function clearMember() {
    setMemberId(null)
    setMemberLabel(null)
    setMemberTouched(true)
  }

  const onFinish = async (values: Record<string, unknown>) => {
    setSaving(true)
    setSaveError(null)
    try {
      const validParts = parts.filter(p => p.stockItemId && p.quantity > 0)
      const payload: Record<string, unknown> = {
        date:         (values.date as dayjs.Dayjs).format('YYYY-MM-DD'),
        time:         (values.time as dayjs.Dayjs).format('HH:mm'),
        customerName: values.customerName,
        phone:        values.phone,
        licensePlate: values.licensePlate,
        odometer:     values.odometer,
        symptoms:     values.symptoms ?? [],
        notes:        values.notes || null,
        cause:        values.cause,
        totalPrice:   values.totalPrice,
        status:       values.status,
        assignedTo:   values.assignedTo || null,
        parts:        validParts.map(p => ({ stockItemId: p.stockItemId, quantity: p.quantity })),
        ...(memberTouched ? { memberId } : {}),
      }

      if (isDestinationShop) {
        for (const key of Object.keys(payload)) {
          if (key !== 'status' && key !== 'parts') delete payload[key]
        }
      }

      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) throw new Error((await res.json()).error || 'บันทึกไม่สำเร็จ')
      message.success('บันทึกเรียบร้อยแล้ว')
      router.push(`/receipt/${id}`)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <Spin size="large" />
      </div>
    )
  }

  const statusChanging = Boolean(currentStatus) && Boolean(watchedStatus) && watchedStatus !== currentStatus
  const effect = statusChanging ? statusEffect(currentStatus, watchedStatus, parts.some(p => p.stockItemId && p.quantity > 0)) : null
  const statusOptions = (SELECTABLE_STATUSES.includes(currentStatus as typeof SELECTABLE_STATUSES[number]) || !currentStatus
    ? SELECTABLE_STATUSES
    : [currentStatus, ...SELECTABLE_STATUSES]).map(s => ({ label: s, value: s }))

  return (
    <div style={{ maxWidth: 720, margin: '32px auto', padding: '0 16px' }}>
      {isDestinationShop && fromShopName && (
        <Alert
          type="success" showIcon style={{ marginBottom: 16 }}
          message={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowDownToLine size={15} /> รับโอนจาก <strong>{fromShopName}</strong> — แก้ไขได้เฉพาะสถานะและอะไหล่</span>}
        />
      )}
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => router.back()}>กลับ</Button>
      </Space>

      <Card>
        <Title level={4} style={{ marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}><Pencil size={18} /> แก้ไขใบงาน</Title>
        <Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
          เลขที่ใบงาน: <strong>{jobNo}</strong>
        </Text>

        <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false} scrollToFirstError={{ block: 'center' }}>
          <Divider orientation="left" style={{ fontWeight: 600 }}>ข้อมูลเบื้องต้น</Divider>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item name="date" label="วันที่รับรถ" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" disabled={isDestinationShop} />
            </Form.Item>
            <Form.Item name="time" label="เวลา" rules={[{ required: true }]}>
              <TimePicker style={{ width: '100%' }} format="HH:mm" disabled={isDestinationShop} />
            </Form.Item>
          </div>
          <Form.Item name="assignedTo" label="ช่างที่รับงาน">
            <Select
              allowClear
              placeholder="เลือกช่าง"
              options={techs.map(t => ({ label: t.name, value: t.id }))}
              disabled={isDestinationShop}
            />
          </Form.Item>

          <Divider orientation="left" style={{ fontWeight: 600 }}>ข้อมูลลูกค้าและรถ</Divider>
          {!isDestinationShop && (
            <Form.Item label="สมาชิก (CRM)">
              {memberId ? (
                <Space wrap>
                  <Text style={{ color: '#16a34a' }}>ผูกกับสมาชิก {memberLabel ?? ''} ✓</Text>
                  <Button size="small" onClick={clearMember}>ยกเลิกการผูก</Button>
                </Space>
              ) : (
                <>
                  <AutoComplete
                    options={memberOptions.map(m => ({ value: m.id, label: `${m.name} (${m.phone})` }))}
                    onSearch={searchMembers}
                    onSelect={selectMember}
                    placeholder="พิมพ์ชื่อหรือเบอร์โทรเพื่อค้นหาสมาชิก"
                    style={{ width: '100%' }}
                  />
                  {!hasVehicle && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      ใบงานนี้ยังไม่ได้ผูกรถใน CRM — ผูกสมาชิกและกรอกทะเบียน ระบบจะบันทึกรถให้เอง
                    </Text>
                  )}
                </>
              )}
            </Form.Item>
          )}
          <Form.Item name="customerName" label="ชื่อ-นามสกุล" rules={[{ required: true }]}>
            <Input disabled={isDestinationShop} />
          </Form.Item>
          <Form.Item name="phone" label="เบอร์โทรศัพท์" rules={[{ required: true }]}>
            <Input disabled={isDestinationShop} />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item name="licensePlate" label="ทะเบียนรถ" rules={[{ required: true }]}>
              <Input disabled={isDestinationShop} />
            </Form.Item>
            <Form.Item name="odometer" label="เลขไมล์ (KM)" rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} min={0} disabled={isDestinationShop} />
            </Form.Item>
          </div>

          <Divider orientation="left" style={{ fontWeight: 600 }}>อาการที่แจ้ง</Divider>
          <Form.Item name="symptoms" label="อาการ">
            <Checkbox.Group options={SYMPTOMS} style={{ display: 'flex', flexDirection: 'column', gap: 8 }} disabled={isDestinationShop} />
          </Form.Item>
          <Form.Item name="notes" label="รายละเอียดเพิ่มเติม">
            <TextArea rows={2} disabled={isDestinationShop} />
          </Form.Item>

          <Divider orientation="left" style={{ fontWeight: 600 }}>บันทึกผลและราคา</Divider>
          <Form.Item name="cause" label="สาเหตุที่พบ / อะไหล่" rules={[{ required: true }]}>
            <TextArea rows={3} disabled={isDestinationShop} />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item name="totalPrice" label="สรุปราคาสุทธิ (บาท)" rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} min={0} disabled={isDestinationShop} />
            </Form.Item>
            <Form.Item name="status" label="สถานะ" rules={[{ required: true }]}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
          {effect && (
            <Alert type="info" showIcon style={{ marginBottom: 16 }} message={`${currentStatus} → ${watchedStatus}`} description={effect} />
          )}

          <Divider orientation="left" style={{ fontWeight: 600 }}>อะไหล่</Divider>
          {parts.map((part, index) => (
            <div key={index} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 32px', gap: 8, marginBottom: 8 }}>
              <Select
                placeholder="เลือกอะไหล่"
                value={part.stockItemId || undefined}
                onChange={v => updatePart(index, 'stockItemId', v)}
                options={stockItems.map(s => ({
                  label: `${s.name} (${s.category}) — พร้อมใช้ ${s.availableQty} ${s.unit}`,
                  value: s.id,
                }))}
              />
              <InputNumber
                min={1}
                value={part.quantity}
                onChange={v => updatePart(index, 'quantity', v ?? 1)}
                style={{ width: '100%' }}
              />
              <Button danger icon={<DeleteOutlined />} onClick={() => setParts(prev => prev.filter((_, i) => i !== index))} />
            </div>
          ))}
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => setParts(prev => [...prev, { stockItemId: '', quantity: 1 }])}
            style={{ marginBottom: 8 }}
            block
          >
            เพิ่มอะไหล่
          </Button>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 16 }}>
            {currentStatus === JOB_STATUS.delivered
              ? 'ใบงานนี้ตัดสต็อกไปแล้ว ถ้าแก้รายการ ระบบจะคืนของเดิมเข้าคลังและตัดตามรายการใหม่'
              : 'ระบบจอง/ตัด/คืนอะไหล่ให้ตรงกับสถานะใบงานเองเมื่อบันทึก'}
          </Text>

          <Divider />
          {saveError && <Alert type="error" showIcon message={saveError} style={{ marginBottom: 16 }} />}
          <Form.Item style={{ marginBottom: 0 }}>
            <Space>
              <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving} size="large">
                บันทึกการแก้ไข
              </Button>
              <Button size="large" onClick={() => router.push(`/receipt/${id}`)}>ยกเลิก</Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>
    </div>
  )
}

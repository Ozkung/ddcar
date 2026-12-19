'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Form, Steps, Button, Input, DatePicker, TimePicker,
  InputNumber, Select, Checkbox, Upload, message, Card, Typography, Divider,
  AutoComplete, Modal,
} from 'antd'
import { InboxOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons'
import type { UploadFile } from 'antd/es/upload/interface'
import dayjs from 'dayjs'
import { JOB_STATUS } from '../job-status'

const { TextArea } = Input
const { Dragger } = Upload
const { Title } = Typography

const SYMPTOMS = [
  'ระบบเครื่องยนต์',
  'ระบบส่งกำลัง',
  'ระบบช่วงล่าง',
  'ระบบปรับอากาศ',
  'ระบบเบรค',
]

const STATUSES = [JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed]

const STEP_REQUIRED_FIELDS: string[][] = [
  ['date', 'time'],
  ['customerName', 'phone', 'licensePlate', 'odometer'],
  [],
  ['cause', 'totalPrice', 'status'],
  [],
  [],
]

interface Tech { id: string; name: string; role: string }
interface StockItemOption { id: string; name: string; unit: string; availableQty: number; category: string }
interface PartRow { stockItemId: string; quantity: number }

export default function IntakeFormPage() {
  const router = useRouter()
  const [form] = Form.useForm()
  const [step, setStep] = useState(0)
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [loading, setLoading] = useState(false)
  const [techs, setTechs] = useState<Tech[]>([])
  const [stockItems, setStockItems] = useState<StockItemOption[]>([])
  const [parts, setParts] = useState<PartRow[]>([])
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberOptions, setMemberOptions] = useState<{ id: string; name: string; phone: string }[]>([])
  const [quickAddOpen, setQuickAddOpen] = useState(false)

  useEffect(() => {
    fetch('/api/users/techs').then(r => r.json()).then(setTechs).catch(() => {})
  }, [])

  // Lazy-load stock items when user reaches step 4
  useEffect(() => {
    if (step === 4 && stockItems.length === 0) {
      fetch('/api/stock?available=true')
        .then(r => r.json())
        .then(setStockItems)
        .catch(() => {})
    }
  }, [step, stockItems.length])

  const goNext = async () => {
    try {
      if (STEP_REQUIRED_FIELDS[step].length > 0) {
        await form.validateFields(STEP_REQUIRED_FIELDS[step])
      }
      setStep(s => s + 1)
    } catch { /* validation error shown by Ant Design */ }
  }

  const goPrev = () => setStep(s => s - 1)

  function updatePart(index: number, field: keyof PartRow, value: string | number) {
    setParts(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p))
  }

  function removePart(index: number) {
    setParts(prev => prev.filter((_, i) => i !== index))
  }

  async function searchMembers(phone: string) {
    if (!phone.trim()) { setMemberOptions([]); return }
    try {
      const res = await fetch(`/api/members?search=${encodeURIComponent(phone)}`)
      const data = await res.json()
      setMemberOptions(Array.isArray(data) ? data : [])
    } catch {
      setMemberOptions([])
    }
  }

  function selectMember(id: string) {
    const found = memberOptions.find(m => m.id === id)
    if (found) {
      setMemberId(found.id)
      form.setFieldsValue({ customerName: found.name, phone: found.phone })
    }
  }

  async function quickAddMember(values: { name: string; phone: string }) {
    try {
      const res = await fetch('/api/members', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (res.ok) {
        setMemberId(data.id)
        form.setFieldsValue({ customerName: data.name, phone: data.phone })
        setQuickAddOpen(false)
      } else {
        message.error(data.error ?? 'เพิ่มสมาชิกไม่สำเร็จ')
      }
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'เพิ่มสมาชิกไม่สำเร็จ')
    }
  }

  const handleSubmit = async () => {
    setLoading(true)
    try {
      const values = form.getFieldsValue(true)

      const validParts = parts.filter(p => p.stockItemId && p.quantity > 0)

      const body = {
        date:        (values.date as dayjs.Dayjs)?.format('YYYY-MM-DD') ?? '',
        time:        (values.time as dayjs.Dayjs)?.format('HH:mm') ?? '',
        customerName: values.customerName ?? '',
        phone:        values.phone ?? '',
        licensePlate: values.licensePlate ?? '',
        odometer:     Number(values.odometer ?? 0),
        symptoms:     Array.isArray(values.symptoms) ? values.symptoms : [],
        notes:        values.notes ?? '',
        cause:        values.cause ?? '',
        totalPrice:   Number(values.totalPrice ?? 0),
        status:       values.status ?? STATUSES[0],
        assignedTo:   values.assignedTo || null,
        memberId:     memberId || undefined,
        parts:        validParts,
      }

      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error ?? 'Failed to save job')
      }

      const { id } = await res.json()

      if (fileList.length > 0) {
        const fd = new FormData()
        fileList.forEach(f => { if (f.originFileObj) fd.append('images', f.originFileObj) })
        const imgRes = await fetch(`/api/jobs/${id}/images`, { method: 'POST', body: fd })
        if (!imgRes.ok) message.warning('บันทึกงานแล้ว แต่อัปโหลดรูปภาพไม่สำเร็จ')
      }

      router.push(`/receipt/${id}`)
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด')
    } finally {
      setLoading(false)
    }
  }

  const STEP_LABELS = ['1. เบื้องต้น', '2. ลูกค้า/รถ', '3. อาการ', '4. ผลและราคา', '5. อะไหล่', '6. รูปภาพ']

  return (
    <div style={{ minHeight: 'calc(100vh - 48px)', background: 'var(--page)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '32px 16px' }}>
      <Card style={{ width: '100%', maxWidth: 560, borderRadius: 16, boxShadow: '0 10px 25px rgba(0,0,0,0.06)' }}>

        <Steps
          current={step}
          size="small"
          style={{ marginBottom: 28 }}
          items={[
            { title: 'เบื้องต้น' },
            { title: 'ลูกค้า/รถ' },
            { title: 'อาการ' },
            { title: 'ผล/ราคา' },
            { title: 'อะไหล่' },
            { title: 'รูปภาพ' },
          ]}
        />

        <Form form={form} layout="vertical" requiredMark={false}>

          {/* ── Step 1: Basic Info + Technician ─────────────── */}
          <div style={{ display: step === 0 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 20 }}>
              {STEP_LABELS[0]}
            </Title>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Form.Item name="date" label="วันที่รับรถ" rules={[{ required: true, message: 'กรุณาเลือกวันที่' }]}>
                <DatePicker style={{ width: '100%' }} placeholder="เลือกวันที่" />
              </Form.Item>
              <Form.Item name="time" label="เวลา" rules={[{ required: true, message: 'กรุณาเลือกเวลา' }]}>
                <TimePicker style={{ width: '100%' }} format="HH:mm" placeholder="เลือกเวลา" />
              </Form.Item>
            </div>
            <Form.Item name="assignedTo" label="ช่างที่รับงาน (ไม่บังคับ)">
              <Select
                allowClear
                placeholder="เลือกช่าง"
                options={techs.map(t => ({ label: t.name, value: t.id }))}
              />
            </Form.Item>
          </div>

          {/* ── Step 2: Customer & Vehicle ───────────────────── */}
          <div style={{ display: step === 1 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 20 }}>
              {STEP_LABELS[1]}
            </Title>
            <Form.Item label="ค้นหาสมาชิก (เบอร์โทร)">
              <AutoComplete
                options={memberOptions.map(m => ({ value: m.id, label: `${m.name} (${m.phone})` }))}
                onSearch={searchMembers}
                onSelect={selectMember}
                placeholder="พิมพ์เบอร์โทรเพื่อค้นหา"
                style={{ width: '100%' }}
              />
              <Button type="link" style={{ padding: '4px 0' }} onClick={() => setQuickAddOpen(true)}>
                + เพิ่มสมาชิกใหม่
              </Button>
              {memberId && <div style={{ color: '#16a34a', fontSize: 13 }}>ผูกกับสมาชิกแล้ว ✓</div>}
            </Form.Item>
            <Form.Item name="customerName" label="ชื่อ-นามสกุล ลูกค้า" rules={[{ required: true, message: 'กรุณาระบุชื่อ' }]}>
              <Input placeholder="ระบุชื่อ-นามสกุล" />
            </Form.Item>
            <Form.Item name="phone" label="เบอร์โทรศัพท์ (สำคัญมาก)" rules={[{ required: true, message: 'กรุณาระบุเบอร์โทร' }]}>
              <Input placeholder="08X-XXX-XXXX" />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Form.Item name="licensePlate" label="ทะเบียนรถ" rules={[{ required: true, message: 'กรุณาระบุทะเบียน' }]}>
                <Input placeholder="กข 1234" />
              </Form.Item>
              <Form.Item name="odometer" label="เลขไมล์ (KM)" rules={[{ required: true, message: 'กรุณาระบุเลขไมล์' }]}>
                <InputNumber style={{ width: '100%' }} min={0} placeholder="0" />
              </Form.Item>
            </div>
          </div>

          {/* ── Step 3: Symptoms ─────────────────────────────── */}
          <div style={{ display: step === 2 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 20 }}>
              {STEP_LABELS[2]}
            </Title>
            <Form.Item name="symptoms" label="เลือกระบบที่มีปัญหา">
              <Checkbox.Group style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {SYMPTOMS.map(s => (
                  <Checkbox
                    key={s}
                    value={s}
                    style={{ background: 'var(--surface)', padding: '10px 14px', borderRadius: 8, marginInlineStart: 0, width: '100%' }}
                  >
                    {s}
                  </Checkbox>
                ))}
              </Checkbox.Group>
            </Form.Item>
            <Form.Item name="notes" label="รายละเอียดเพิ่มเติม">
              <TextArea rows={2} placeholder="อาการอื่น ๆ ที่ลูกค้าแจ้ง" />
            </Form.Item>
            <div style={{ background: 'var(--warning-bg)', border: '1px dashed #f97316', padding: '12px 16px', borderRadius: 8, fontSize: '0.875rem', color: 'var(--warning-text)', fontStyle: 'italic' }}>
              <strong>ธุรการพูด:</strong> "เดี๋ยวช่างนัทจะเช็คอย่างละเอียดและโทรแจ้งราคาก่อนซ่อมนะคะ"
            </div>
          </div>

          {/* ── Step 4: Result & Price ───────────────────────── */}
          <div style={{ display: step === 3 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 20 }}>
              {STEP_LABELS[3]}
            </Title>
            <Form.Item name="cause" label="สาเหตุที่พบ / อะไหล่" rules={[{ required: true, message: 'กรุณาระบุสาเหตุ' }]}>
              <TextArea rows={3} placeholder="เช่น ผ้าเบรคหมด, น้ำมันเครื่องรั่ว" />
            </Form.Item>
            <Form.Item name="totalPrice" label="สรุปราคาสุทธิ (บาท)" rules={[{ required: true, message: 'กรุณาระบุราคา' }]}>
              <InputNumber style={{ width: '100%' }} min={0} precision={2} placeholder="0.00" />
            </Form.Item>
            <Form.Item name="status" label="สถานะ" initialValue={STATUSES[0]} rules={[{ required: true }]}>
              <Select options={STATUSES.map(s => ({ label: s, value: s }))} />
            </Form.Item>
          </div>

          {/* ── Step 5: Parts ────────────────────────────────── */}
          <div style={{ display: step === 4 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 8 }}>
              {STEP_LABELS[4]}
            </Title>
            <p style={{ color: 'var(--muted)', fontSize: '0.875rem', marginBottom: 16 }}>
              เลือกอะไหล่จากคลังที่ใช้ในงานนี้ (ไม่บังคับ)
            </p>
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
                  max={stockItems.find(s => s.id === part.stockItemId)?.availableQty ?? 9999}
                  value={part.quantity}
                  onChange={v => updatePart(index, 'quantity', v ?? 1)}
                  style={{ width: '100%' }}
                />
                <Button danger icon={<DeleteOutlined />} onClick={() => removePart(index)} />
              </div>
            ))}
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => setParts(prev => [...prev, { stockItemId: '', quantity: 1 }])}
              block
            >
              เพิ่มอะไหล่
            </Button>
          </div>

          {/* ── Step 6: Image Upload ─────────────────────────── */}
          <div style={{ display: step === 5 ? 'block' : 'none' }}>
            <Title level={5} style={{ borderLeft: '4px solid #2563eb', paddingLeft: 10, marginBottom: 20 }}>
              {STEP_LABELS[5]}
            </Title>
            <Dragger
              accept=".jpg,.jpeg,.png,.webp"
              maxCount={10}
              fileList={fileList}
              multiple
              onChange={({ fileList: fl }) => setFileList(fl)}
              beforeUpload={() => false}
              listType="picture"
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined style={{ fontSize: 40, color: '#2563eb' }} />
              </p>
              <p style={{ fontWeight: 600 }}>คลิกหรือลากไฟล์รูปภาพมาวางที่นี่</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                รองรับ JPG, PNG, WEBP · สูงสุด 10 รูป · ไม่เกิน 5 MB/รูป (ไม่บังคับ)
              </p>
            </Dragger>
          </div>
        </Form>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 28 }}>
          {step > 0 ? (
            <Button onClick={goPrev} disabled={loading}>กลับ</Button>
          ) : (
            <div />
          )}
          {step < 5 ? (
            <Button type="primary" onClick={goNext}>ถัดไป →</Button>
          ) : (
            <Button
              type="primary"
              style={{ background: '#10b981', borderColor: '#10b981' }}
              onClick={handleSubmit}
              loading={loading}
            >
              บันทึกงาน ✓
            </Button>
          )}
        </div>
      </Card>

      <Modal title="เพิ่มสมาชิกใหม่" open={quickAddOpen} onCancel={() => setQuickAddOpen(false)} footer={null}>
        <Form layout="vertical" onFinish={quickAddMember} initialValues={{ name: form.getFieldValue('customerName'), phone: form.getFieldValue('phone') }}>
          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="เบอร์โทร" name="phone" rules={[{ required: true, message: 'กรุณากรอกเบอร์โทร' }]}>
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit">เพิ่มสมาชิก</Button>
        </Form>
      </Modal>
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Form, Button, Input, DatePicker, TimePicker,
  InputNumber, Select, Checkbox, Upload, message,
  AutoComplete, Modal,
} from 'antd'
import {
  InboxOutlined, PlusOutlined, DeleteOutlined, CarOutlined, CalendarOutlined,
  UserOutlined, ToolOutlined, FileTextOutlined, AppstoreOutlined, PictureOutlined,
  CheckOutlined, ArrowLeftOutlined, ArrowRightOutlined, SaveOutlined, InfoCircleOutlined,
} from '@ant-design/icons'
import type { UploadFile } from 'antd/es/upload/interface'
import dayjs from 'dayjs'
import { JOB_STATUS } from '../job-status'
import styles from './JobIntakeForm.module.css'

const { TextArea } = Input
const { Dragger } = Upload

const INTAKE_STEPS = [
  { label: 'เบื้องต้น', title: 'ข้อมูลรับรถ', description: 'ระบุวัน เวลา และช่างผู้รับงาน', icon: <CalendarOutlined /> },
  { label: 'ลูกค้าและรถ', title: 'ข้อมูลลูกค้าและรถ', description: 'ค้นหาสมาชิกหรือกรอกข้อมูลรถเข้าซ่อม', icon: <UserOutlined /> },
  { label: 'อาการ', title: 'อาการที่ลูกค้าแจ้ง', description: 'เลือกระบบที่มีปัญหาและเพิ่มรายละเอียด', icon: <ToolOutlined /> },
  { label: 'ผลและราคา', title: 'ผลตรวจและราคา', description: 'บันทึกสาเหตุ ราคาประเมิน และสถานะงาน', icon: <FileTextOutlined /> },
  { label: 'อะไหล่', title: 'อะไหล่ที่ใช้', description: 'เพิ่มรายการจากคลังอะไหล่ได้ตามต้องการ', icon: <AppstoreOutlined /> },
  { label: 'รูปภาพ', title: 'รูปภาพประกอบ', description: 'แนบภาพรถหรืออาการก่อนซ่อม แล้วบันทึกใบงาน', icon: <PictureOutlined /> },
]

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
  const values = Form.useWatch([], form) ?? {}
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

  const activeStep = INTAKE_STEPS[step]
  const price = typeof values.totalPrice === 'number'
    ? new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(values.totalPrice)
    : '—'

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.headerIcon}><CarOutlined /></div>
          <div className={styles.headerText}>
            <div className={styles.eyebrow}>งานบริการ / รับรถใหม่</div>
            <h1>รับรถเข้าซ่อม</h1>
            <p>สร้างใบงานและบันทึกข้อมูลรถเข้ารับบริการ</p>
          </div>
          <div className={styles.stepBadge}>ขั้นตอน {step + 1} / {INTAKE_STEPS.length}</div>
        </header>

        <div className={styles.progressTrack} aria-label={`ขั้นตอนที่ ${step + 1} จาก ${INTAKE_STEPS.length}`}>
          <div className={styles.progressFill} style={{ width: `${((step + 1) / INTAKE_STEPS.length) * 100}%` }} />
        </div>

        <div className={styles.workspace}>
          <aside className={styles.sidebar}>
            <div className={styles.sidebarTitle}>ขั้นตอนการรับรถ</div>
            <nav className={styles.stepList} aria-label="ขั้นตอนการรับรถ">
              {INTAKE_STEPS.map((item, index) => (
                <button
                  key={item.label}
                  type="button"
                  className={`${styles.stepButton} ${index === step ? styles.currentStep : ''} ${index < step ? styles.completedStep : ''}`}
                  disabled={index > step || loading}
                  aria-current={index === step ? 'step' : undefined}
                  onClick={() => setStep(index)}
                >
                  <span className={styles.stepIcon}>{index < step ? <CheckOutlined /> : item.icon}</span>
                  <span className={styles.stepText}><small>ขั้นตอน {index + 1}</small><strong>{item.label}</strong></span>
                </button>
              ))}
            </nav>
            <div className={styles.summary}>
              <div className={styles.summaryTitle}>สรุปใบงาน</div>
              <dl>
                <div><dt>ทะเบียนรถ</dt><dd>{values.licensePlate || '—'}</dd></div>
                <div><dt>ลูกค้า</dt><dd>{values.customerName || '—'}</dd></div>
                <div><dt>ราคา</dt><dd>{price === '—' ? price : `${price} ฿`}</dd></div>
              </dl>
            </div>
          </aside>

          <section className={styles.formPanel}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionIcon}>{activeStep.icon}</span>
              <div>
                <div className={styles.sectionKicker}>ขั้นตอน {step + 1}</div>
                <h2>{activeStep.title}</h2>
                <p>{activeStep.description}</p>
              </div>
            </div>

        <Form form={form} layout="vertical" requiredMark={false}>

          {/* ── Step 1: Basic Info + Technician ─────────────── */}
          <div style={{ display: step === 0 ? 'block' : 'none' }}>
            <div className={styles.fieldGrid}>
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
            <div className={styles.fieldGrid}>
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
            <Form.Item name="symptoms" label="เลือกระบบที่มีปัญหา">
              <Checkbox.Group className={styles.symptomGrid}>
                {SYMPTOMS.map(s => (
                  <Checkbox
                    key={s}
                    value={s}
                    className={`${styles.symptomOption} ${(values.symptoms ?? []).includes(s) ? styles.symptomSelected : ""}`}
                  >
                    {s}
                  </Checkbox>
                ))}
              </Checkbox.Group>
            </Form.Item>
            <Form.Item name="notes" label="รายละเอียดเพิ่มเติม">
              <TextArea rows={2} placeholder="อาการอื่น ๆ ที่ลูกค้าแจ้ง" />
            </Form.Item>
            <div className={styles.hint}><InfoCircleOutlined /> บันทึกอาการเพิ่มเติมที่ลูกค้าแจ้ง เพื่อให้ช่างตรวจสอบได้ครบถ้วน</div>
          </div>

          {/* ── Step 4: Result & Price ───────────────────────── */}
          <div style={{ display: step === 3 ? 'block' : 'none' }}>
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
            <div className={styles.hint}><InfoCircleOutlined /> เลือกอะไหล่จากคลังได้ตามต้องการ</div>
            {parts.map((part, index) => (
              <div key={index} className={styles.partRow}>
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
            <div className={styles.review}>
              <div className={styles.reviewTitle}><FileTextOutlined /> ตรวจสอบก่อนบันทึก</div>
              <dl>
                <div><dt>ลูกค้า</dt><dd>{values.customerName || '—'}</dd></div>
                <div><dt>ทะเบียนรถ</dt><dd>{values.licensePlate || '—'}</dd></div>
                <div><dt>ราคาสุทธิ</dt><dd>{price === '—' ? price : `${price} ฿`}</dd></div>
              </dl>
            </div>
            <Dragger className={styles.upload}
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

            <div className={styles.formFooter}>
              <div>
                {step > 0 && <Button icon={<ArrowLeftOutlined />} onClick={goPrev} disabled={loading}>ย้อนกลับ</Button>}
              </div>
              {step < INTAKE_STEPS.length - 1 ? (
                <Button type="primary" onClick={goNext}>ถัดไป <ArrowRightOutlined /></Button>
              ) : (
                <Button type="primary" icon={<SaveOutlined />} onClick={handleSubmit} loading={loading}>บันทึกใบงาน</Button>
              )}
            </div>
          </section>
        </div>
      </div>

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
    </main>
  )
}

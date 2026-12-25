'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Table, Input, Select, DatePicker, Button, Tag,
  Space, Typography, Tooltip, Modal, Alert, message
} from 'antd'
import { SearchOutlined, DownloadOutlined, EyeOutlined, EditOutlined, UndoOutlined } from '@ant-design/icons'
import { ClipboardList } from 'lucide-react'
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table'
import type { RangePickerProps } from 'antd/es/date-picker'
import { JOB_STATUS, JOB_STATUSES, REVERT_TARGETS, canTransition } from '@/features/jobs/job-status'

const { Title } = Typography
const { RangePicker } = DatePicker

const STATUS_COLORS: Record<string, string> = {
  [JOB_STATUS.approved]:    'blue',
  [JOB_STATUS.inProgress]:  'processing',
  [JOB_STATUS.completed]:   'orange',
  [JOB_STATUS.delivered]:   'green',
  [JOB_STATUS.cancelled]:   'red',
  [JOB_STATUS.transferred]: 'purple',
}

/** Closed states: nothing can follow them, so the cell renders as a plain tag. */
const TERMINAL = new Set<string>([JOB_STATUS.delivered, JOB_STATUS.cancelled])

/** Irreversible moves get a confirmation that says what they do to stock and points. */
const CONFIRM_COPY: Record<string, { title: string; body: string; okText: string; danger: boolean }> = {
  [JOB_STATUS.delivered]: {
    title: 'ยืนยันส่งมอบและเก็บเงิน?',
    body: 'จะตัดสต็อกอะไหล่จริง สะสมแต้มให้สมาชิก และล็อกใบงานถาวร ย้อนกลับไม่ได้',
    okText: 'ส่งมอบ',
    danger: false,
  },
  [JOB_STATUS.cancelled]: {
    title: 'ยืนยันยกเลิกใบงาน?',
    body: 'จะคืนยอดจองอะไหล่กลับเข้าคลัง และล็อกใบงานถาวร ย้อนกลับไม่ได้',
    okText: 'ยกเลิกใบงาน',
    danger: true,
  },
}

/**
 * Statuses a user may pick as a target. "ถ่ายงานออก" is excluded: only accepting
 * a transfer may set it (updateJob refuses it from a form).
 */
const SELECTABLE_STATUSES: string[] = JOB_STATUSES.filter(s => s !== JOB_STATUS.transferred)

interface JobRow {
  id: string
  jobNo: string
  date: string
  customerName: string
  licensePlate: string
  symptoms: string[]
  totalPrice: number
  status: string
}

export default function JobReport({ canRevert = false }: { canRevert?: boolean }) {
  const [data, setData]           = useState<JobRow[]>([])
  const [total, setTotal]         = useState(0)
  const [loading, setLoading]     = useState(false)
  const [search, setSearch]       = useState('')
  const [status, setStatus]       = useState<string | undefined>()
  const [dateFrom, setDateFrom]   = useState('')
  const [dateTo, setDateTo]       = useState('')
  const [page, setPage]           = useState(1)
  const [pageSize, setPageSize]   = useState(20)
  const [reverting, setReverting] = useState<JobRow | null>(null)
  const [revertTo, setRevertTo]   = useState<string>(JOB_STATUS.completed)
  const [revertReason, setRevertReason] = useState('')
  const [revertBusy, setRevertBusy] = useState(false)

  const isFilterChange = useRef(false)

  const buildParams = useCallback(() => {
    const p = new URLSearchParams()
    p.set('page', String(page))
    p.set('pageSize', String(pageSize))
    if (search)   p.set('search', search)
    if (status)   p.set('status', status)
    if (dateFrom) p.set('dateFrom', dateFrom)
    if (dateTo)   p.set('dateTo', dateTo)
    return p
  }, [page, pageSize, search, status, dateFrom, dateTo])

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/jobs?${buildParams()}`)
      if (!res.ok) throw new Error('fetch failed')
      const json = await res.json()
      setData(json.data)
      setTotal(json.total)
    } catch {
      message.error('โหลดข้อมูลไม่สำเร็จ')
    } finally {
      setLoading(false)
    }
  }, [buildParams])

  // When filters change: reset to page 1 and fetch
  useEffect(() => {
    isFilterChange.current = true
    setPage(1)
  }, [search, status, dateFrom, dateTo])

  // Fetch whenever page/pageSize changes, OR after filter-reset lands
  useEffect(() => {
    if (isFilterChange.current) {
      isFilterChange.current = false
      // page was just reset to 1; this effect fires with page=1 already
    }
    fetchData()
  }, [fetchData])

  const handleDateRange: RangePickerProps['onChange'] = (_, strings) => {
    setDateFrom(strings[0])
    setDateTo(strings[1])
  }

  const handleExport = () => {
    const params = buildParams()
    // Remove pagination params for full export
    params.delete('page')
    params.delete('pageSize')
    window.open(`/api/jobs/export?${params}`, '_blank')
  }

  const handleTableChange = (pagination: TablePaginationConfig) => {
    setPage(pagination.current ?? 1)
    setPageSize(pagination.pageSize ?? 20)
  }

  const applyStatus = async (id: string, newStatus: string) => {
    // Optimistic update
    setData(prev => prev.map(row => row.id === id ? { ...row, status: newStatus } : row))
    try {
      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!res.ok) {
        // The service explains why (stock short, VIN missing, bad transition);
        // show that rather than a generic failure.
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'อัปเดตสถานะไม่สำเร็จ')
      }
      message.success('อัปเดตสถานะเรียบร้อย')
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ')
      fetchData() // Revert to server state on error
    }
  }

  const submitRevert = async () => {
    if (!reverting) return
    setRevertBusy(true)
    try {
      const res = await fetch(`/api/jobs/${reverting.id}/revert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus: revertTo, reason: revertReason }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'ย้อนสถานะไม่สำเร็จ')
      message.success('ย้อนสถานะเรียบร้อย')
      setReverting(null)
      setRevertReason('')
      fetchData()
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'ย้อนสถานะไม่สำเร็จ')
    } finally {
      setRevertBusy(false)
    }
  }

  const handleStatusChange = (id: string, newStatus: string) => {
    const confirm = CONFIRM_COPY[newStatus]
    if (!confirm) { void applyStatus(id, newStatus); return }
    Modal.confirm({
      title: confirm.title,
      content: confirm.body,
      okText: confirm.okText,
      cancelText: 'กลับ',
      okButtonProps: { danger: confirm.danger },
      onOk: () => applyStatus(id, newStatus),
    })
  }

  const columns: ColumnsType<JobRow> = [
    {
      title: 'เลขที่ใบงาน',
      dataIndex: 'jobNo',
      key: 'jobNo',
      render: (jobNo: string, record: JobRow) => (
        <a href={`/receipt/${record.id}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>
          {jobNo}
        </a>
      ),
    },
    { title: 'วันที่', dataIndex: 'date', key: 'date', width: 110 },
    { title: 'ชื่อลูกค้า', dataIndex: 'customerName', key: 'customerName' },
    { title: 'ทะเบียนรถ', dataIndex: 'licensePlate', key: 'licensePlate', width: 110 },
    {
      title: 'อาการ',
      dataIndex: 'symptoms',
      key: 'symptoms',
      render: (symptoms: string[]) => symptoms.join(', ') || '—',
      ellipsis: true,
    },
    {
      title: 'ราคาสุทธิ (บาท)',
      dataIndex: 'totalPrice',
      key: 'totalPrice',
      align: 'right',
      width: 130,
      render: (price: number) => price.toLocaleString('th-TH', { minimumFractionDigits: 2 }),
    },
    {
      title: 'สถานะ',
      dataIndex: 'status',
      key: 'status',
      width: 220,
      render: (s: string, record: JobRow) => {
        if (TERMINAL.has(s)) {
          return (
            <Space size={6}>
              <Tag color={STATUS_COLORS[s] ?? 'default'} style={{ margin: 0 }}>{s}</Tag>
              {canRevert && (
                <Tooltip title="ย้อนสถานะ (ต้องระบุเหตุผล)">
                  <Button
                    size="small" type="text" icon={<UndoOutlined />}
                    onClick={() => { setReverting(record); setRevertTo(JOB_STATUS.completed); setRevertReason('') }}
                  />
                </Tooltip>
              )}
            </Space>
          )
        }
        // Always list the current value so a job in "ถ่ายงานออก" still renders.
        const targets = SELECTABLE_STATUSES.includes(s) ? SELECTABLE_STATUSES : [s, ...SELECTABLE_STATUSES]
        return (
          <Select
            value={s}
            size="small"
            style={{ width: '100%' }}
            onChange={(newStatus) => handleStatusChange(record.id, newStatus)}
            options={targets.map(st => ({
              label: <Tag color={STATUS_COLORS[st] ?? 'default'} style={{ margin: 0 }}>{st}</Tag>,
              value: st,
              // Greyed out rather than hidden: the user sees the whole ladder
              // and learns which rungs are reachable from here.
              disabled: st !== s && !canTransition(s, st),
            }))}
          />
        )
      },
    },
    {
      title: '',
      key: 'actions',
      width: 90,
      render: (_: unknown, record: JobRow) => (
        <Space size={4}>
          <Tooltip title="ดูใบงาน">
            <Button
              type="text"
              icon={<EyeOutlined />}
              href={`/receipt/${record.id}`}
              target="_blank"
            />
          </Tooltip>
          <Tooltip title="แก้ไข">
            <Button
              type="text"
              icon={<EditOutlined />}
              href={`/edit/${record.id}`}
            />
          </Tooltip>
        </Space>
      ),
    },
  ]

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200, margin: '0 auto' }}>
      <Title level={4} style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}><ClipboardList size={20} /> รายงานงานซ่อม</Title>

      {/* Filter bar */}
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          prefix={<SearchOutlined />}
          placeholder="ค้นหาชื่อลูกค้า / ทะเบียนรถ"
          style={{ width: 260 }}
          allowClear
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <RangePicker
          placeholder={['วันที่เริ่มต้น', 'วันที่สิ้นสุด']}
          onChange={handleDateRange}
          format="YYYY-MM-DD"
        />
        <Select
          placeholder="กรองตามสถานะ"
          allowClear
          style={{ width: 220 }}
          value={status}
          onChange={setStatus}
          options={JOB_STATUSES.map(s => ({
            label: <Tag color={STATUS_COLORS[s] ?? 'default'} style={{ margin: 0 }}>{s}</Tag>,
            value: s,
          }))}
        />
        <Button icon={<DownloadOutlined />} onClick={handleExport}>
          ส่งออก CSV
        </Button>
      </Space>

      <Table
        columns={columns}
        dataSource={data}
        rowKey="id"
        loading={loading}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '50'],
          showTotal: (t) => `ทั้งหมด ${t} รายการ`,
        }}
        onChange={handleTableChange}
        scroll={{ x: 900 }}
        size="middle"
      />
      <Modal
        open={reverting !== null}
        title={reverting ? `ย้อนสถานะใบงาน ${reverting.jobNo}` : ''}
        onCancel={() => setReverting(null)}
        onOk={submitRevert}
        okText="ย้อนสถานะ"
        cancelText="กลับ"
        okButtonProps={{ danger: true, disabled: !revertReason.trim() }}
        confirmLoading={revertBusy}
        destroyOnHidden
      >
        {reverting && (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Alert
              type="warning" showIcon
              message={reverting.status === JOB_STATUS.delivered ? 'ใบงานนี้ส่งมอบและเก็บเงินแล้ว' : 'ใบงานนี้ถูกยกเลิกแล้ว'}
              description={reverting.status === JOB_STATUS.delivered
                ? 'ระบบจะคืนอะไหล่ที่ตัดไปกลับเข้าคลัง และถอนแต้มที่ให้สมาชิกไปแล้ว (บันทึกเป็นรายการติดลบ ไม่ลบประวัติ) ถ้าสมาชิกใช้แต้มนั้นไปแล้วจะย้อนไม่ได้'
                : 'ระบบจะจองอะไหล่ของใบงานนี้ใหม่ตามสถานะปลายทาง ถ้าของในคลังไม่พอจะย้อนไม่ได้'}
            />
            <div>
              <Typography.Text strong>ย้อนกลับไปที่</Typography.Text>
              <Select
                style={{ width: '100%', marginTop: 4 }}
                value={revertTo}
                onChange={setRevertTo}
                options={REVERT_TARGETS.map(st => ({
                  label: <Tag color={STATUS_COLORS[st] ?? 'default'} style={{ margin: 0 }}>{st}</Tag>,
                  value: st,
                }))}
              />
            </div>
            <div>
              <Typography.Text strong>เหตุผล <Typography.Text type="danger">*</Typography.Text></Typography.Text>
              <Input.TextArea
                rows={3} maxLength={500} showCount
                style={{ marginTop: 4 }}
                value={revertReason}
                onChange={e => setRevertReason(e.target.value)}
                placeholder="เช่น กดส่งมอบผิดใบ / ลูกค้ายังไม่ได้ชำระเงิน"
              />
            </div>
          </Space>
        )}
      </Modal>
    </div>
  )
}

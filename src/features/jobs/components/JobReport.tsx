'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Table, Input, Select, DatePicker, Button, Tag, Card, Radio,
  Space, Typography, Tooltip, Modal, Alert, message,
} from 'antd'
import { SearchOutlined, DownloadOutlined, EyeOutlined, EditOutlined } from '@ant-design/icons'
import { ClipboardList } from 'lucide-react'
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table'
import type { RangePickerProps } from 'antd/es/date-picker'
import { JOB_STATUS, JOB_STATUSES, REVERT_TARGETS, canTransition } from '@/features/jobs/job-status'
import { SELECTABLE_STATUSES, STATUS_COLORS, TERMINAL, type JobRow } from './report-shared'
import JobDrawer from './JobDrawer'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

type CancelChoice = 'release' | 'consumed'

type Props = {
  /** jobs.change_status — forward moves, delivery and cancellation. */
  canChangeStatus?: boolean
  /** jobs.revert_status — reopening a closed job. */
  canRevert?: boolean
}

export default function JobReport({ canChangeStatus = false, canRevert = false }: Props) {
  const [data, setData]         = useState<JobRow[]>([])
  const [total, setTotal]       = useState(0)
  const [counts, setCounts]     = useState<Record<string, number>>({})
  const [loading, setLoading]   = useState(false)
  const [search, setSearch]     = useState('')
  const [status, setStatus]     = useState<string | undefined>()
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo]     = useState('')
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(20)

  // The row the drawer shows, kept in state so it survives the row paging or
  // filtering out of the current list; refreshed from the list when present.
  const [selectedRow, setSelectedRow] = useState<JobRow | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const [cancelling, setCancelling] = useState<JobRow | null>(null)
  const [cancelChoice, setCancelChoice] = useState<CancelChoice>('release')
  const [cancelBusy, setCancelBusy] = useState(false)

  const [reverting, setReverting] = useState<JobRow | null>(null)
  const [revertTo, setRevertTo] = useState<string>(JOB_STATUS.completed)
  const [revertReason, setRevertReason] = useState('')
  const [revertBusy, setRevertBusy] = useState(false)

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
      setCounts(json.counts ?? {})
      setRefreshKey(k => k + 1)
    } catch {
      message.error('โหลดข้อมูลไม่สำเร็จ')
    } finally {
      setLoading(false)
    }
  }, [buildParams])

  // Fetch whenever any query input changes. Filter handlers reset the page
  // themselves, so no second effect is needed to do it.
  useEffect(() => {
    void (async () => { await fetchData() })()
  }, [fetchData])

  const selected = selectedRow ? (data.find(r => r.id === selectedRow.id) ?? selectedRow) : null
  const openDrawer = (row: JobRow) => setSelectedRow(row)

  const changeSearch = (value: string) => { setSearch(value); setPage(1) }
  const changeStatus = (value: string | undefined) => { setStatus(value); setPage(1) }
  const handleDateRange: RangePickerProps['onChange'] = (_, strings) => {
    setDateFrom(strings[0])
    setDateTo(strings[1])
    setPage(1)
  }

  const handleExport = () => {
    const params = buildParams()
    params.delete('page')
    params.delete('pageSize')
    window.open(`/api/jobs/export?${params}`, '_blank')
  }

  const handleTableChange = (pagination: TablePaginationConfig) => {
    setPage(pagination.current ?? 1)
    setPageSize(pagination.pageSize ?? 20)
  }

  /* ── status changes: one dispatcher for the row dropdown and the drawer ── */

  const applyStatus = async (id: string, newStatus: string, extra: Record<string, unknown> = {}) => {
    const res = await fetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus, ...extra }),
    })
    if (!res.ok) {
      // The service explains why (stock short, VIN missing, bad transition).
      const body = await res.json().catch(() => ({}))
      throw new Error(body.error || 'อัปเดตสถานะไม่สำเร็จ')
    }
  }

  const runStatus = async (id: string, newStatus: string, extra?: Record<string, unknown>) => {
    try {
      await applyStatus(id, newStatus, extra)
      message.success('อัปเดตสถานะเรียบร้อย')
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ', 6)
    } finally {
      fetchData()
    }
  }

  const requestStatus = (job: JobRow, target: string) => {
    if (target === job.status) return
    if (target === JOB_STATUS.cancelled) {
      if (job.jobParts.length === 0) {
        Modal.confirm({
          title: `ยกเลิกใบงาน ${job.jobNo}?`,
          content: 'ใบงานนี้ไม่มีอะไหล่ จะถูกล็อกถาวรหลังยกเลิก',
          okText: 'ยกเลิกใบงาน', cancelText: 'กลับ', okButtonProps: { danger: true },
          onOk: () => runStatus(job.id, JOB_STATUS.cancelled, { partsConsumed: false }),
        })
        return
      }
      setCancelChoice('release')
      setCancelling(job)
      return
    }
    if (target === JOB_STATUS.delivered) {
      Modal.confirm({
        title: 'ยืนยันส่งมอบและเก็บเงิน?',
        content: 'จะตัดสต็อกอะไหล่จริง สะสมแต้มให้สมาชิก และล็อกใบงาน',
        okText: 'ส่งมอบ', cancelText: 'กลับ',
        onOk: () => runStatus(job.id, JOB_STATUS.delivered),
      })
      return
    }
    void runStatus(job.id, target)
  }

  const submitCancel = async () => {
    if (!cancelling) return
    setCancelBusy(true)
    try {
      await applyStatus(cancelling.id, JOB_STATUS.cancelled, { partsConsumed: cancelChoice === 'consumed' })
      message.success(cancelChoice === 'consumed' ? 'ยกเลิกใบงานและหักอะไหล่จากคลังแล้ว' : 'ยกเลิกใบงานและคืนอะไหล่เข้าคลังแล้ว')
      setCancelling(null)
      fetchData()
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'ยกเลิกใบงานไม่สำเร็จ', 6)
    } finally {
      setCancelBusy(false)
    }
  }

  const requestRevert = (job: JobRow) => {
    setReverting(job)
    setRevertTo(JOB_STATUS.completed)
    setRevertReason('')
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
      fetchData()
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'ย้อนสถานะไม่สำเร็จ', 6)
    } finally {
      setRevertBusy(false)
    }
  }

  /* ── table ─────────────────────────────────────────────────────────────── */

  const stop = (e: React.MouseEvent) => e.stopPropagation()

  const columns: ColumnsType<JobRow> = [
    {
      title: 'เลขที่ใบงาน',
      dataIndex: 'jobNo',
      key: 'jobNo',
      render: (jobNo: string, record: JobRow) => (
        <a href={`/receipt/${record.id}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }} onClick={stop}>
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
      width: 230,
      render: (s: string, record: JobRow) => {
        // Only a holder of jobs.change_status gets a control; everyone else, and
        // every closed row, sees the state as a tag and goes through the drawer.
        if (!canChangeStatus || TERMINAL.has(s)) {
          return <Tag color={STATUS_COLORS[s] ?? 'default'} style={{ margin: 0 }}>{s}</Tag>
        }
        const targets = SELECTABLE_STATUSES.includes(s) ? SELECTABLE_STATUSES : [s, ...SELECTABLE_STATUSES]
        return (
          <div onClick={stop}>
            <Select
              value={s}
              size="small"
              style={{ width: '100%' }}
              onChange={(target) => requestStatus(record, target)}
              options={targets.map(st => ({
                label: <Tag color={STATUS_COLORS[st] ?? 'default'} style={{ margin: 0 }}>{st}</Tag>,
                value: st,
                // Greyed out rather than hidden so the whole ladder stays visible.
                disabled: st !== s && !canTransition(s, st),
              }))}
            />
          </div>
        )
      },
    },
    {
      title: '',
      key: 'actions',
      width: 90,
      render: (_: unknown, record: JobRow) => (
        <Space size={4} onClick={stop}>
          <Tooltip title="ดูใบงาน">
            <Button type="text" icon={<EyeOutlined />} href={`/receipt/${record.id}`} target="_blank" />
          </Tooltip>
          <Tooltip title="แก้ไข">
            <Button type="text" icon={<EditOutlined />} href={`/edit/${record.id}`} />
          </Tooltip>
        </Space>
      ),
    },
  ]

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200, margin: '0 auto' }}>
      <Title level={4} style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
        <ClipboardList size={20} /> รายงานงานซ่อม
      </Title>

      {/* Status tiles: counts under the current search/date filters; click to filter */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
        {JOB_STATUSES.map(s => {
          const active = status === s
          return (
            <Card
              key={s}
              size="small"
              hoverable
              onClick={() => changeStatus(active ? undefined : s)}
              style={{
                cursor: 'pointer',
                borderColor: active ? '#2563eb' : undefined,
                background: active ? 'rgba(37, 99, 235, 0.06)' : undefined,
              }}
            >
              <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1 }}>{counts[s] ?? 0}</div>
              <Tag color={STATUS_COLORS[s] ?? 'default'} style={{ marginTop: 8, marginRight: 0 }}>{s}</Tag>
            </Card>
          )
        })}
      </div>

      {/* Filter bar */}
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          prefix={<SearchOutlined />}
          placeholder="ค้นหาชื่อลูกค้า / ทะเบียนรถ"
          style={{ width: 260 }}
          allowClear
          value={search}
          onChange={e => changeSearch(e.target.value)}
        />
        <RangePicker
          placeholder={['วันที่เริ่มต้น', 'วันที่สิ้นสุด']}
          onChange={handleDateRange}
          format="YYYY-MM-DD"
        />
        {status && (
          <Button onClick={() => changeStatus(undefined)}>ล้างตัวกรองสถานะ</Button>
        )}
        <Button icon={<DownloadOutlined />} onClick={handleExport}>ส่งออก CSV</Button>
        <Text type="secondary" style={{ fontSize: 12 }}>คลิกที่แถวเพื่อดูรายละเอียดและเปลี่ยนสถานะ</Text>
      </Space>

      <Table
        columns={columns}
        dataSource={data}
        rowKey="id"
        loading={loading}
        onRow={(record) => ({ onClick: () => openDrawer(record), style: { cursor: 'pointer' } })}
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

      <JobDrawer
        job={selected}
        open={selectedRow !== null}
        onClose={() => setSelectedRow(null)}
        canChangeStatus={canChangeStatus}
        canRevert={canRevert}
        refreshKey={refreshKey}
        onRequestStatus={requestStatus}
        onRequestRevert={requestRevert}
      />

      {/* Cancel with parts: did they go onto the car? */}
      <Modal
        open={cancelling !== null}
        title={cancelling ? `ยกเลิกใบงาน ${cancelling.jobNo}` : ''}
        onCancel={() => setCancelling(null)}
        onOk={submitCancel}
        okText="ยกเลิกใบงาน"
        cancelText="กลับ"
        okButtonProps={{ danger: true }}
        confirmLoading={cancelBusy}
        destroyOnHidden
      >
        {cancelling && (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div>
              <Text strong>ใบงานนี้มีอะไหล่ {cancelling.jobParts.length} รายการ</Text>
              <div style={{ marginTop: 4, color: 'var(--muted, #888)', fontSize: 13 }}>
                {cancelling.jobParts.map(p => (
                  <div key={p.stockItemId}>{p.stockItem.name} × {p.quantity} {p.stockItem.unit}</div>
                ))}
              </div>
            </div>
            <Text strong>อะไหล่ถูกใช้งานไปแล้วหรือยัง?</Text>
            <Radio.Group value={cancelChoice} onChange={e => setCancelChoice(e.target.value as CancelChoice)}>
              <Space direction="vertical">
                <Radio value="release">
                  <Text strong>ยังไม่ได้ใช้</Text> — คืนอะไหล่เข้าคลัง ยอดจองถูกปล่อย
                </Radio>
                <Radio value="consumed">
                  <Text strong>ใช้ไปแล้ว</Text> — หักออกจากคลังทันที (บันทึกใน log สต็อก)
                </Radio>
              </Space>
            </Radio.Group>
            <Alert
              type={cancelChoice === 'consumed' ? 'warning' : 'info'}
              showIcon
              message={cancelChoice === 'consumed'
                ? 'สต็อกจะลดลงเท่าจำนวนในใบงาน และใบงานจะถูกล็อก ถ้าย้อนสถานะภายหลังระบบจะคืนของให้'
                : 'ไม่มีการเปลี่ยนแปลงยอดคงเหลือ ใบงานจะถูกล็อกหลังยกเลิก'}
            />
          </Space>
        )}
      </Modal>

      {/* Revert a closed job: reason required */}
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
                : reverting.stockStatus === 'deducted'
                  ? 'อะไหล่ที่หักไปตอนยกเลิกจะถูกคืนเข้าคลัง แล้วจองใหม่ตามสถานะปลายทาง'
                  : 'ระบบจะจองอะไหล่ของใบงานนี้ใหม่ตามสถานะปลายทาง ถ้าของในคลังไม่พอจะย้อนไม่ได้'}
            />
            <div>
              <Text strong>ย้อนกลับไปที่</Text>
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
              <Text strong>เหตุผล <Text type="danger">*</Text></Text>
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

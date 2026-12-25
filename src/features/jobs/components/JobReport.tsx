'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Table, Input, Select, DatePicker, Button, Tag, Card,
  Space, Typography, Tooltip, Modal, Alert, message,
} from 'antd'
import { SearchOutlined, DownloadOutlined, EyeOutlined, EditOutlined } from '@ant-design/icons'
import { ClipboardList } from 'lucide-react'
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table'
import type { RangePickerProps } from 'antd/es/date-picker'
import { JOB_STATUS, JOB_STATUSES, SELECTABLE_STATUSES } from '@/features/jobs/job-status'
import { STATUS_COLORS, statusEffect, type JobRow } from './report-shared'
import JobDrawer from './JobDrawer'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

type Props = {
  /** jobs.edit_any or jobs.edit_own: the status control is shown; the API still checks ownership. */
  canEdit?: boolean
}

export default function JobReport({ canEdit = false }: Props) {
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
  // The last refusal from the API, kept on screen until the next attempt or
  // dismissed: a toast is gone before a full sentence can be read.
  const [error, setError] = useState<string | null>(null)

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
      setError('โหลดข้อมูลไม่สำเร็จ')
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

  const applyStatus = async (job: JobRow, target: string) => {
    setError(null)
    try {
      const res = await fetch(`/api/jobs/${job.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: target }),
      })
      if (!res.ok) {
        // The service explains the one thing it still refuses: stock short, points spent.
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'อัปเดตสถานะไม่สำเร็จ')
      }
      message.success(`${job.jobNo}: ${target}`)
    } catch (err) {
      setError(`${job.jobNo}: ${err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ'}`)
    } finally {
      fetchData()
    }
  }

  // Moves that touch stock or points get one confirmation saying what will
  // happen; everything else applies at once.
  const requestStatus = (job: JobRow, target: string) => {
    if (target === job.status) return
    const effect = statusEffect(job.status, target, job.jobParts.length > 0)
    if (!effect) { void applyStatus(job, target); return }
    Modal.confirm({
      title: `${job.jobNo} → ${target}`,
      content: effect,
      okText: 'ยืนยัน', cancelText: 'กลับ',
      okButtonProps: { danger: target === JOB_STATUS.cancelled },
      onOk: () => applyStatus(job, target),
    })
  }

  const statusOptions = (current: string) =>
    (SELECTABLE_STATUSES.includes(current as typeof SELECTABLE_STATUSES[number]) ? SELECTABLE_STATUSES : [current, ...SELECTABLE_STATUSES])
      .map(st => ({ label: <Tag color={STATUS_COLORS[st] ?? 'default'} style={{ margin: 0 }}>{st}</Tag>, value: st }))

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
        if (!canEdit) return <Tag color={STATUS_COLORS[s] ?? 'default'} style={{ margin: 0 }}>{s}</Tag>
        return (
          <div onClick={stop}>
            <Select
              value={s}
              size="small"
              style={{ width: '100%' }}
              onChange={(target) => requestStatus(record, target)}
              options={statusOptions(s)}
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
        <Text type="secondary" style={{ fontSize: 12 }}>คลิกที่แถวเพื่อดูรายละเอียด · เปลี่ยนสถานะได้จากช่องสถานะ</Text>
      </Space>

      {error && (
        <Alert type="error" showIcon closable message={error} onClose={() => setError(null)} style={{ marginBottom: 12 }} />
      )}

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
        canEdit={canEdit}
        refreshKey={refreshKey}
        error={error}
        onRequestStatus={requestStatus}
      />
    </div>
  )
}

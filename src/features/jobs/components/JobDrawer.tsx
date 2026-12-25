'use client'

import { useEffect, useState } from 'react'
import { Alert, Button, Descriptions, Divider, Drawer, Empty, Space, Spin, Steps, Tag, Timeline, Typography, message } from 'antd'
import { ArrowRightOutlined, CloseCircleOutlined, UndoOutlined } from '@ant-design/icons'
import { JOB_STATUS, isClosedStatus } from '@/features/jobs/job-status'
import { STAGES, STATUS_COLORS, nextStatusOf, skipTargetsOf, type JobDetail, type JobRow } from './report-shared'

const { Text } = Typography

const STAGE_LABEL: Record<string, string> = {
  [JOB_STATUS.approved]:   'อนุมัติ',
  [JOB_STATUS.inProgress]: 'กำลังซ่อม',
  [JOB_STATUS.completed]:  'ซ่อมเสร็จ',
  [JOB_STATUS.delivered]:  'ส่งมอบ',
}

function formatBaht(value: number | undefined): string {
  return value === undefined ? '—' : `${value.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`
}

/** antd Timeline accepts CSS colours, not the Tag presets. */
function timelineColor(to: string | undefined, kind: string | undefined): string {
  if (kind === 'REVERT') return 'red'
  switch (to) {
    case JOB_STATUS.delivered: return 'green'
    case JOB_STATUS.cancelled: return 'red'
    case JOB_STATUS.completed: return 'orange'
    case JOB_STATUS.transferred: return 'purple'
    case undefined: return 'gray'
    default: return 'blue'
  }
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })
}

type Props = {
  job: JobRow | null
  open: boolean
  onClose: () => void
  canChangeStatus: boolean
  canRevert: boolean
  /** Changes whenever the list refreshes, so the drawer reloads its detail. */
  refreshKey: number
  onRequestStatus: (job: JobRow, target: string) => void
  onRequestRevert: (job: JobRow) => void
}

/**
 * One place for everything about a job's lifecycle: where it is, where it can
 * go, and how it got here. Every status action on the report page funnels
 * through the two callbacks so the confirmation and cancel-with-parts flows
 * live with the table, not here.
 */
export default function JobDrawer({
  job, open, onClose, canChangeStatus, canRevert, refreshKey, onRequestStatus, onRequestRevert,
}: Props) {
  const [detail, setDetail] = useState<JobDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const jobId = job?.id

  useEffect(() => {
    if (!open || !jobId) return
    let active = true
    void (async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/jobs/${jobId}`)
        if (!res.ok) throw new Error('load failed')
        const data: JobDetail = await res.json()
        if (active) setDetail(data)
      } catch {
        if (active) message.error('โหลดรายละเอียดใบงานไม่สำเร็จ')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [open, jobId, refreshKey])

  // `detail` is the fully-typed record; `current` is whatever we can show right now.
  const extra: JobDetail | null = detail && detail.id === jobId ? detail : null
  const current: JobRow | null = extra ?? job
  const status = current?.status ?? ''
  const closed = isClosedStatus(status)
  const stageIndex = STAGES.indexOf(status)
  const next = nextStatusOf(status)
  const skips = skipTargetsOf(status)
  const activities = extra?.activities ?? []

  return (
    <Drawer
      open={open && job !== null}
      onClose={onClose}
      width={520}
      title={current ? (
        <Space>
          <span>{current.jobNo}</span>
          <Tag color={STATUS_COLORS[status] ?? 'default'} style={{ margin: 0 }}>{status}</Tag>
        </Space>
      ) : null}
    >
      {!current ? null : (
        <Spin spinning={loading}>
          {stageIndex >= 0 ? (
            <Steps
              size="small"
              current={stageIndex}
              status={status === JOB_STATUS.delivered ? 'finish' : 'process'}
              items={STAGES.map(s => ({ title: STAGE_LABEL[s] }))}
              style={{ marginBottom: 20 }}
            />
          ) : status === JOB_STATUS.cancelled ? (
            <Alert type="error" showIcon message="ใบงานถูกยกเลิกแล้ว" style={{ marginBottom: 20 }} />
          ) : (
            <Alert
              type="info" showIcon style={{ marginBottom: 20 }}
              message="ใบงานถูกถ่ายออกไปร้านอื่น"
              description={current.transfer?.toShop?.name ? `ปลายทาง: ${current.transfer.toShop.name}` : undefined}
            />
          )}

          <Descriptions size="small" column={1} bordered items={[
            { key: 'customer', label: 'ลูกค้า', children: `${current.customerName} · ${current.phone}` },
            { key: 'plate', label: 'ทะเบียน', children: current.licensePlate },
            { key: 'when', label: 'วันที่รับรถ', children: `${current.date} ${current.time}` },
            { key: 'price', label: 'ราคาสุทธิ', children: `${current.totalPrice.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท` },
            ...(extra ? [
              { key: 'odo', label: 'เลขไมล์', children: `${extra.odometer.toLocaleString('th-TH')} กม.` },
              { key: 'cause', label: 'สาเหตุ / งานที่ทำ', children: extra.cause },
            ] : []),
            { key: 'symptoms', label: 'อาการ', children: current.symptoms.length ? current.symptoms.join(', ') : '—' },
            {
              key: 'parts', label: `อะไหล่ (${current.jobParts.length})`,
              children: current.jobParts.length === 0 ? '—' : (
                <div>
                  {current.jobParts.map(p => (
                    <div key={p.stockItemId}>{p.stockItem.name} × {p.quantity} {p.stockItem.unit}</div>
                  ))}
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    สต็อก: {current.stockStatus === 'deducted' ? 'ตัดแล้ว' : current.stockStatus === 'reserved' ? 'จองไว้' : 'ยังไม่จอง'}
                  </Text>
                </div>
              ),
            },
          ]} />

          <Divider orientation="left" style={{ fontWeight: 600 }}>การดำเนินการ</Divider>
          {!closed && canChangeStatus && (
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {next && (
                <Button type="primary" size="large" block icon={<ArrowRightOutlined />} onClick={() => onRequestStatus(current, next)}>
                  {next}
                </Button>
              )}
              {skips.length > 0 && (
                <Space wrap size={6}>
                  {skips.map(s => (
                    <Button key={s} size="small" onClick={() => onRequestStatus(current, s)}>ข้ามไป: {s}</Button>
                  ))}
                </Space>
              )}
              <Button danger block icon={<CloseCircleOutlined />} onClick={() => onRequestStatus(current, JOB_STATUS.cancelled)}>
                ยกเลิกใบงาน
              </Button>
            </Space>
          )}
          {!closed && !canChangeStatus && (
            <Text type="secondary">คุณไม่มีสิทธิ์เปลี่ยนสถานะใบงาน</Text>
          )}
          {closed && canRevert && (
            <Button icon={<UndoOutlined />} onClick={() => onRequestRevert(current)}>ย้อนสถานะ (ต้องระบุเหตุผล)</Button>
          )}
          {closed && !canRevert && (
            <Text type="secondary">ใบงานปิดแล้ว</Text>
          )}

          <Divider orientation="left" style={{ fontWeight: 600 }}>ประวัติสถานะ</Divider>
          {activities.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีประวัติการเปลี่ยนสถานะ" />
          ) : (
            <Timeline items={activities.map(a => ({
              color: timelineColor(a.meta?.to, a.meta?.kind),
              children: (
                <div>
                  <Text strong>{a.actorName}</Text>
                  <Text type="secondary"> · {formatWhen(a.createdAt)}</Text>
                  {a.meta?.kind === 'PRICE_CHANGE' ? (
                    <div>
                      <Tag color="gold" style={{ marginRight: 6 }}>แก้ราคา</Tag>
                      {formatBaht(a.meta.fromPrice)} → <Text strong>{formatBaht(a.meta.toPrice)}</Text>
                    </div>
                  ) : (
                    <div>
                      {a.meta?.kind === 'REVERT' && <Tag color="red" style={{ marginRight: 6 }}>ย้อน</Tag>}
                      {a.meta?.from ?? '—'} → <Text strong>{a.meta?.to ?? '—'}</Text>
                      {a.meta?.partsConsumed === true && <Tag style={{ marginLeft: 6 }}>หักอะไหล่</Tag>}
                    </div>
                  )}
                  {a.body && <Text type="secondary" style={{ fontSize: 12 }}>{a.body}</Text>}
                </div>
              ),
            }))} />
          )}
        </Spin>
      )}
    </Drawer>
  )
}

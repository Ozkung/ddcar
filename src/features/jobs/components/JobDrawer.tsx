'use client'

import { useEffect, useState } from 'react'
import { Alert, Button, Descriptions, Divider, Drawer, Empty, Select, Space, Spin, Steps, Tag, Timeline, Typography, message } from 'antd'
import { ArrowRightOutlined, CloseCircleOutlined } from '@ant-design/icons'
import { JOB_STATUS, SELECTABLE_STATUSES } from '@/features/jobs/job-status'
import { STAGES, STATUS_COLORS, nextStatusOf, type JobDetail, type JobRow } from './report-shared'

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

/** A move to an earlier stage of the ladder, or out of a closed state. */
function isBackward(from: string | undefined, to: string | undefined): boolean {
  if (!from || !to) return false
  if (from === JOB_STATUS.delivered || from === JOB_STATUS.cancelled) return to !== JOB_STATUS.cancelled
  return STAGES.indexOf(to) >= 0 && STAGES.indexOf(to) < STAGES.indexOf(from)
}

/** antd Timeline accepts CSS colours, not the Tag presets. */
function timelineColor(from: string | undefined, to: string | undefined): string {
  if (isBackward(from, to)) return 'red'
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
  canEdit: boolean
  /** Changes whenever the list refreshes, so the drawer reloads its detail. */
  refreshKey: number
  /** The report's last refusal, shown next to the controls that caused it. */
  error: string | null
  onRequestStatus: (job: JobRow, target: string) => void
}

/**
 * One place for everything about a job's lifecycle: where it is, where it can
 * go, and how it got here. Status actions funnel through the report's one
 * callback so the confirmation lives with the table, not here.
 */
export default function JobDrawer({ job, open, onClose, canEdit, refreshKey, error, onRequestStatus }: Props) {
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
  const stageIndex = STAGES.indexOf(status)
  const next = nextStatusOf(status)
  const activities = extra?.activities ?? []
  const options = (SELECTABLE_STATUSES.includes(status as typeof SELECTABLE_STATUSES[number]) ? SELECTABLE_STATUSES : [status, ...SELECTABLE_STATUSES])
    .map(st => ({ label: <Tag color={STATUS_COLORS[st] ?? 'default'} style={{ margin: 0 }}>{st}</Tag>, value: st }))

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

          <Divider orientation="left" style={{ fontWeight: 600 }}>สถานะ</Divider>
          {canEdit ? (
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {error && <Alert type="error" showIcon message={error} />}
              <Select
                value={status}
                style={{ width: '100%' }}
                onChange={(target) => onRequestStatus(current, target)}
                options={options}
              />
              {next && (
                <Button type="primary" block icon={<ArrowRightOutlined />} onClick={() => onRequestStatus(current, next)}>
                  {next}
                </Button>
              )}
              {status !== JOB_STATUS.cancelled && (
                <Button danger block icon={<CloseCircleOutlined />} onClick={() => onRequestStatus(current, JOB_STATUS.cancelled)}>
                  ยกเลิกใบงาน
                </Button>
              )}
              <Text type="secondary" style={{ fontSize: 12 }}>
                เลือกสถานะใดก็ได้ ระบบจะจอง/ตัด/คืนอะไหล่และปรับแต้มสมาชิกให้ตรงกับสถานะเอง
              </Text>
            </Space>
          ) : (
            <Text type="secondary">คุณไม่มีสิทธิ์แก้ไขใบงาน</Text>
          )}

          <Divider orientation="left" style={{ fontWeight: 600 }}>ประวัติ</Divider>
          {activities.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีประวัติการเปลี่ยนแปลง" />
          ) : (
            <Timeline items={activities.map(a => ({
              color: a.meta?.kind === 'PRICE_CHANGE' ? 'gold' : timelineColor(a.meta?.from, a.meta?.to),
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
                      {isBackward(a.meta?.from, a.meta?.to) && <Tag color="red" style={{ marginRight: 6 }}>ย้อน</Tag>}
                      {a.meta?.from ?? '—'} → <Text strong>{a.meta?.to ?? '—'}</Text>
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

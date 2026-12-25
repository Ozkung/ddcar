'use client'

import { Tag, Typography, Divider, Button, Alert, Space } from 'antd'
import { useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import PrintButton from './PrintButton'
import ImageGallery from './ImageGallery'
import JobSheet, { type JobSheetData } from './JobSheet'
import Link from 'next/link'
import { EditOutlined } from '@ant-design/icons'
import { Clock, ArrowLeftRight, ArrowDownToLine } from 'lucide-react'

const { Title } = Typography

const STATUS_COLORS: Record<string, string> = {
  'ลูกค้าอนุมัติซ่อมแล้ว':  'blue',
  'ซ่อมเสร็จเรียบร้อยแล้ว': 'orange',
  'ส่งมอบและเก็บเงินแล้ว':  'green',
  'ถ่ายงานออก':              'purple',
}

interface TransferInfo {
  id: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
  fromShop: { name: string; refCode: string }
  toShop:   { name: string; refCode: string }
}

interface JobData extends JobSheetData {
  id: string
  shopId: string | null
  images: { id: string; filename: string }[]
  transfer: TransferInfo | null
}

interface Props {
  job: JobData
  currentShopId: string
}

export default function ReceiptContent({ job, currentShopId }: Props) {
  const router = useRouter()
  const transfer = job.transfer

  // Determine perspective
  const isSourceShop = job.shopId === currentShopId
  const isSourcePending  = isSourceShop && transfer?.status === 'PENDING'
  const isSourceAccepted = isSourceShop && transfer?.status === 'ACCEPTED'
  const isDestAccepted   = !isSourceShop && transfer?.status === 'ACCEPTED'

  // 30-second polling + visibilitychange when source is tracking
  const shouldPoll = isSourcePending || isSourceAccepted
  const refresh = useCallback(() => router.refresh(), [router])

  useEffect(() => {
    if (!shouldPoll) return
    const interval = setInterval(refresh, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
  }, [shouldPoll, refresh])

  // The browser prints the tab title in the page header, and offers it as the
  // PDF file name: make it the job number rather than the app name.
  useEffect(() => {
    const previous = document.title
    document.title = `ใบงาน ${job.jobNo}`
    return () => { document.title = previous }
  }, [job.jobNo])

  async function cancelTransfer() {
    const res = await fetch(`/api/jobs/${job.id}/transfer`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel' }),
    })
    if (res.ok) router.refresh()
  }

  // Edit button only shows when job is not actively being transferred
  const showEdit = !transfer || (transfer.status !== 'ACCEPTED' && transfer.status !== 'PENDING')

  return (
    <div style={{ maxWidth: 820, margin: '32px auto', padding: '0 16px' }}>

      {/* Source shop: PENDING — waiting for destination to accept */}
      {isSourcePending && transfer && (
        <Alert
          type="warning"
          className="no-print"
          style={{ marginBottom: 16 }}
          message={
            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Clock size={15} /> รอ <strong>{transfer.toShop.name}</strong> กดรับงาน</span>
              <Button size="small" danger onClick={cancelTransfer}>ยกเลิกการโอน</Button>
            </Space>
          }
        />
      )}

      {/* Source shop: ACCEPTED — tracking destination progress */}
      {isSourceAccepted && transfer && (
        <Alert
          type="info"
          className="no-print"
          style={{ marginBottom: 16 }}
          message={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <ArrowLeftRight size={15} /> ถ่ายงานออกไปยัง <strong>{transfer.toShop.name}</strong>{' '}
              ({transfer.toShop.refCode}) — สถานะปัจจุบัน:{' '}
              <Tag color={STATUS_COLORS[job.status] ?? 'default'}>{job.status}</Tag>
            </span>
          }
        />
      )}

      {/* Destination shop: ACCEPTED */}
      {isDestAccepted && transfer && (
        <Alert
          type="success"
          className="no-print"
          style={{ marginBottom: 16 }}
          message={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowDownToLine size={15} /> รับโอนจาก <strong>{transfer.fromShop.name}</strong> ({transfer.fromShop.refCode})</span>
          }
        />
      )}

      {/* Action buttons */}
      <div className="no-print" style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        {showEdit && (
          <Link href={`/edit/${job.id}`}>
            <Button icon={<EditOutlined />}>แก้ไขใบงาน</Button>
          </Link>
        )}
        <PrintButton />
      </div>

      <JobSheet job={job} />

      {/* Photos are for the screen: a job sheet does not print them. */}
      {job.images.length > 0 && (
        <div className="no-print">
          <Divider />
          <Title level={5}>รูปภาพประกอบ</Title>
          <ImageGallery images={job.images} jobId={job.id} />
        </div>
      )}
    </div>
  )
}

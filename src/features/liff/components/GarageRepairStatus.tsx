import { Card, Empty, Space, Steps, Tag, Typography } from 'antd'
import { CarOutlined, ToolOutlined } from '@ant-design/icons'
import { JOB_STATUS } from '@/features/jobs/job-status'

export type GarageRepair = {
  id: string
  jobNo: string
  licensePlate: string
  status: string
}

const stages = [
  { status: JOB_STATUS.approved, label: 'รับงาน' },
  { status: JOB_STATUS.inProgress, label: 'กำลังซ่อม' },
  { status: JOB_STATUS.completed, label: 'ซ่อมเสร็จ' },
  { status: JOB_STATUS.delivered, label: 'ส่งมอบ' },
]

function RepairCard({ repair }: { repair: GarageRepair }) {
  const cancelled = repair.status === JOB_STATUS.cancelled
  const transferred = repair.status === JOB_STATUS.transferred
  const index = stages.findIndex(stage => stage.status === repair.status)
  return (
    <Card style={{ borderRadius: 16 }}>
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <div>
          <Typography.Text type="secondary"><CarOutlined /> {repair.licensePlate}</Typography.Text>
          <Typography.Title level={4} style={{ margin: '4px 0' }}>ใบงาน {repair.jobNo}</Typography.Title>
          <Tag color={cancelled ? 'red' : index >= 2 ? 'green' : 'blue'}>{repair.status}</Tag>
        </div>
        {cancelled || transferred ? (
          <Typography.Text type="secondary">
            {cancelled ? 'ใบงานนี้ถูกยกเลิกแล้ว' : 'ใบงานอยู่ระหว่างโอนงาน'}
          </Typography.Text>
        ) : index >= 0 ? (
          <Steps direction="vertical" size="small" current={index} status={index === stages.length - 1 ? 'finish' : 'process'}
            items={stages.map(stage => ({ title: stage.label }))} />
        ) : null}
      </Space>
    </Card>
  )
}

export default function GarageRepairStatus({ repairs }: { repairs: GarageRepair[] }) {
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3} style={{ margin: 0 }}><ToolOutlined /> สถานะรถเข้าซ่อม</Typography.Title>
        <Typography.Text type="secondary">ติดตามความคืบหน้าของใบงานแต่ละคัน</Typography.Text>
      </div>
      {repairs.length ? repairs.map(repair => <RepairCard key={repair.id} repair={repair} />) : (
        <Card style={{ borderRadius: 16 }}>
          <Empty description="ยังไม่มีใบงานที่เชื่อมกับ Garage นี้" />
        </Card>
      )}
    </Space>
  )
}

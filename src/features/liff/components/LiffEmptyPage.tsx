import { Card, Empty, Typography } from 'antd'

export default function LiffEmptyPage({ title, description }: { title: string; description: string }) {
  return (
    <Card style={{ borderRadius: 18 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>{title}</Typography.Title>
      <Empty description={description} />
    </Card>
  )
}

'use client'

import { useState } from 'react'
import { Alert, Button, Card, Checkbox, Divider, Form, Input, Space, Switch, Tag, Typography, message } from 'antd'
import { saveLineOaSettings, type LineOaSettingsInitial, type LineOaSettingsInput } from '../settings.actions'

export default function LineOaSettingsForm({ initial }: { initial: LineOaSettingsInitial }) {
  const [form] = Form.useForm<LineOaSettingsInput>()
  const [saving, setSaving] = useState(false)
  const [hasChannelSecret, setHasChannelSecret] = useState(initial.hasChannelSecret)
  const [hasAccessToken, setHasAccessToken] = useState(initial.hasAccessToken)

  const clearChannelSecret = Form.useWatch('clearChannelSecret', form)
  const clearAccessToken = Form.useWatch('clearAccessToken', form)

  async function onFinish(values: LineOaSettingsInput) {
    setSaving(true)
    try {
      const result = await saveLineOaSettings(values)
      if (result.ok) {
        setHasChannelSecret(Boolean(result.hasChannelSecret))
        setHasAccessToken(Boolean(result.hasAccessToken))
        form.setFieldsValue({
          channelSecret: '',
          accessToken: '',
          clearChannelSecret: false,
          clearAccessToken: false,
        })
        message.success('บันทึกการตั้งค่าแล้ว')
      } else {
        message.error(result.error)
      }
    } catch {
      message.error('บันทึกไม่สำเร็จ กรุณาลองใหม่')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card style={{ maxWidth: 680, margin: '24px auto' }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>Setup LINE OA</Typography.Title>
      <Alert
        type="info"
        showIcon
        message="ตั้งค่าข้อมูลประจำอู่, ข้อมูลการเชื่อมต่อ Messaging API / LIFF และประเภทการแจ้งเตือน (Channel Secret และ Access Token ถูกเข้ารหัสก่อนบันทึก)"
        style={{ marginBottom: 24 }}
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          name: initial.name,
          basicId: initial.basicId,
          liffId: initial.liffId,
          channelId: initial.channelId,
          channelSecret: '',
          accessToken: '',
          clearChannelSecret: false,
          clearAccessToken: false,
          jobNotifications: initial.jobNotifications,
          pointsNotifications: initial.pointsNotifications,
        }}
        onFinish={onFinish}
      >
        <Divider orientation="left">ข้อมูลบัญชีทางการ</Divider>
        <Form.Item name="name" label="ชื่อ LINE OA">
          <Input maxLength={100} placeholder="ชื่อบัญชีทางการ" />
        </Form.Item>
        <Form.Item name="basicId" label="Basic ID">
          <Input maxLength={100} placeholder="@yourshop" />
        </Form.Item>

        <Divider orientation="left">LIFF &amp; Messaging API</Divider>
        <Form.Item name="liffId" label="LIFF ID">
          <Input maxLength={100} placeholder="1234567890-AbCdEfGh" autoComplete="off" />
        </Form.Item>
        <Form.Item name="channelId" label="Channel ID">
          <Input maxLength={100} placeholder="1234567890" autoComplete="off" />
        </Form.Item>

        <Form.Item
          label={
            <Space size={8}>
              <span>Channel Secret</span>
              <Tag color={hasChannelSecret ? 'green' : 'default'}>
                {hasChannelSecret ? 'บันทึกแล้ว' : 'ยังไม่ได้ตั้งค่า'}
              </Tag>
            </Space>
          }
          style={{ marginBottom: hasChannelSecret ? 8 : 24 }}
        >
          <Form.Item name="channelSecret" noStyle>
            <Input.Password
              maxLength={200}
              disabled={Boolean(clearChannelSecret)}
              placeholder={hasChannelSecret ? 'เว้นว่างหากไม่ต้องการเปลี่ยน' : 'กรอก Channel Secret'}
              autoComplete="new-password"
            />
          </Form.Item>
          {hasChannelSecret && (
            <Form.Item name="clearChannelSecret" valuePropName="checked" style={{ marginTop: 6, marginBottom: 0 }}>
              <Checkbox>ล้างค่า Channel Secret ที่บันทึกไว้</Checkbox>
            </Form.Item>
          )}
        </Form.Item>

        <Form.Item
          label={
            <Space size={8}>
              <span>Access Token (Channel Access Token)</span>
              <Tag color={hasAccessToken ? 'green' : 'default'}>
                {hasAccessToken ? 'บันทึกแล้ว' : 'ยังไม่ได้ตั้งค่า'}
              </Tag>
            </Space>
          }
          style={{ marginBottom: hasAccessToken ? 8 : 24 }}
        >
          <Form.Item name="accessToken" noStyle>
            <Input.Password
              maxLength={1000}
              disabled={Boolean(clearAccessToken)}
              placeholder={hasAccessToken ? 'เว้นว่างหากไม่ต้องการเปลี่ยน' : 'กรอก Long-lived Channel Access Token'}
              autoComplete="new-password"
            />
          </Form.Item>
          {hasAccessToken && (
            <Form.Item name="clearAccessToken" valuePropName="checked" style={{ marginTop: 6, marginBottom: 0 }}>
              <Checkbox>ล้างค่า Access Token ที่บันทึกไว้</Checkbox>
            </Form.Item>
          )}
        </Form.Item>

        <Divider orientation="left">การแจ้งเตือน</Divider>
        <Form.Item name="jobNotifications" label="แจ้งสถานะใบงาน" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item name="pointsNotifications" label="แจ้งแต้มสมาชิก" valuePropName="checked">
          <Switch />
        </Form.Item>

        <Button type="primary" htmlType="submit" loading={saving}>บันทึก</Button>
      </Form>
    </Card>
  )
}

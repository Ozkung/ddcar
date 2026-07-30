'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Form, Input, Select, DatePicker, Button, Card, Typography, Alert, Avatar, Upload } from 'antd'
import { UserOutlined, CameraOutlined } from '@ant-design/icons'
import type { UploadProps } from 'antd'
import dayjs from 'dayjs'
import type { Gender } from '@prisma/client'

const { Title } = Typography

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'MALE',   label: 'ชาย' },
  { value: 'FEMALE', label: 'หญิง' },
  { value: 'OTHER',  label: 'อื่นๆ' },
]

interface User {
  id: string
  name: string
  email: string
  phone: string | null
  birthDate: Date | null
  gender: Gender | null
  avatar: string | null
}

function avatarUrl(userId: string, filename: string) {
  return `/api/uploads/avatars/${userId}/${filename}`
}

export function ProfileForm({ user }: { user: User }) {
  const router = useRouter()
  const { update } = useSession()
  const [form] = Form.useForm()
  const [passwordForm] = Form.useForm()

  const [avatar, setAvatar] = useState(user.avatar)
  const [avatarUploading, setAvatarUploading] = useState(false)

  const [savingProfile, setSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileSuccess, setProfileSuccess] = useState(false)

  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState(false)

  async function onFinishProfile(values: {
    name: string
    phone: string
    birthDate?: dayjs.Dayjs
    gender?: Gender
  }) {
    setSavingProfile(true)
    setProfileError(null)
    setProfileSuccess(false)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name,
          phone: values.phone,
          birthDate: values.birthDate ? values.birthDate.format('YYYY-MM-DD') : null,
          gender: values.gender ?? null,
        }),
      })
      const data = await res.json()
      if (!res.ok) { setProfileError(data.error); return }

      await update({ name: values.name })
      setProfileSuccess(true)
      router.refresh()
    } catch {
      setProfileError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally {
      setSavingProfile(false)
    }
  }

  const uploadProps: UploadProps = {
    showUploadList: false,
    accept: 'image/jpeg,image/png,image/webp',
    beforeUpload: async (file) => {
      setAvatarUploading(true)
      setProfileError(null)
      try {
        const formData = new FormData()
        formData.append('avatar', file)
        const res = await fetch('/api/profile/avatar', { method: 'POST', body: formData })
        const data = await res.json()
        if (!res.ok) { setProfileError(data.error); return false }

        setAvatar(data.avatar)
        await update({ image: avatarUrl(user.id, data.avatar) })
        router.refresh()
      } catch {
        setProfileError('อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่')
      } finally {
        setAvatarUploading(false)
      }
      return false
    },
  }

  async function onFinishPassword(values: {
    currentPassword: string
    newPassword: string
    confirmPassword: string
  }) {
    setSavingPassword(true)
    setPasswordError(null)
    setPasswordSuccess(false)
    try {
      const res = await fetch('/api/profile/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      })
      const data = await res.json()
      if (!res.ok) { setPasswordError(data.error); return }

      setPasswordSuccess(true)
      passwordForm.resetFields()
    } catch {
      setPasswordError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div style={{ padding: '1.5rem 2rem', maxWidth: 480 }}>
      <Title level={4}>โปรไฟล์ของฉัน</Title>

      <Card style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
          <Upload {...uploadProps}>
            <div style={{ position: 'relative', cursor: 'pointer', width: 96, height: 96 }}>
              <Avatar
                size={96}
                icon={<UserOutlined />}
                src={avatar ? avatarUrl(user.id, avatar) : undefined}
              />
              <div style={{
                position: 'absolute', bottom: 0, right: 0,
                background: '#2563eb', borderRadius: '50%',
                width: 28, height: 28, display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                color: 'white', border: '2px solid white',
              }}>
                <CameraOutlined style={{ fontSize: 13 }} />
              </div>
            </div>
          </Upload>
        </div>
        {avatarUploading && <Alert message="กำลังอัปโหลด..." type="info" style={{ marginBottom: 16 }} />}

        {profileError && <Alert message={profileError} type="error" style={{ marginBottom: 16 }} />}
        {profileSuccess && <Alert message="บันทึกสำเร็จ" type="success" style={{ marginBottom: 16 }} />}

        <Form
          form={form}
          layout="vertical"
          onFinish={onFinishProfile}
          initialValues={{
            name: user.name,
            phone: user.phone ?? '',
            birthDate: user.birthDate ? dayjs(user.birthDate) : undefined,
            gender: user.gender ?? undefined,
          }}
        >
          <Form.Item label="อีเมล">
            <Input value={user.email} disabled />
          </Form.Item>
          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="เบอร์โทร" name="phone" rules={[{ required: true, message: 'กรุณากรอกเบอร์โทร' }]}>
            <Input maxLength={10} />
          </Form.Item>
          <Form.Item label="วันเกิด" name="birthDate">
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item label="เพศ" name="gender">
            <Select options={GENDER_OPTIONS} allowClear placeholder="เลือกเพศ" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={savingProfile}>บันทึก</Button>
        </Form>
      </Card>

      <Card>
        <Title level={5}>เปลี่ยนรหัสผ่าน</Title>
        {passwordError && <Alert message={passwordError} type="error" style={{ marginBottom: 16 }} />}
        {passwordSuccess && <Alert message="เปลี่ยนรหัสผ่านสำเร็จ" type="success" style={{ marginBottom: 16 }} />}
        <Form form={passwordForm} layout="vertical" onFinish={onFinishPassword}>
          <Form.Item
            label="รหัสผ่านเดิม"
            name="currentPassword"
            rules={[{ required: true, message: 'กรุณากรอกรหัสผ่านเดิม' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            label="รหัสผ่านใหม่"
            name="newPassword"
            rules={[{ required: true, min: 8, message: 'อย่างน้อย 8 ตัวอักษร' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            label="ยืนยันรหัสผ่านใหม่"
            name="confirmPassword"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'กรุณายืนยันรหัสผ่านใหม่' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) return Promise.resolve()
                  return Promise.reject(new Error('รหัสผ่านไม่ตรงกัน'))
                },
              }),
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={savingPassword}>เปลี่ยนรหัสผ่าน</Button>
        </Form>
      </Card>
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, Button, Card, Form, Input, Select, Space, Switch, Tag, Typography } from 'antd'

const { Title, Text } = Typography

export interface RoleOption {
  id: string
  code: string
  name: string
  description: string | null
  color: string
  loginScope: 'ADMIN' | 'STAFF'
  shopId: string | null
  permissionCount: number
}

export interface ShopOption {
  id: string
  name: string
}

interface Props {
  mode: 'create' | 'edit'
  roles: RoleOption[]
  shops?: ShopOption[]
  isSuperAdmin: boolean
  currentUserId: string
  currentShopId: string
  initialUser?: {
    id: string
    name: string
    email: string
    roleId: string
    shopId: string
    shopName: string
    isActive: boolean
  }
}

export function UserForm({
  mode,
  roles,
  shops = [],
  isSuperAdmin,
  currentUserId,
  currentShopId,
  initialUser,
}: Props) {
  const router = useRouter()
  const [form] = Form.useForm()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedShopId, setSelectedShopId] = useState<string>(initialUser?.shopId ?? currentShopId)

  const assignableRoles = useMemo(
    () =>
      roles.filter(r => {
        if (r.code === 'SUPER_ADMIN' && !isSuperAdmin) return false
        return r.shopId === null || r.shopId === selectedShopId
      }),
    [roles, selectedShopId, isSuperAdmin],
  )

  const selectedRoleId = Form.useWatch('roleId', form) as string | undefined
  const selectedRole = roles.find(r => r.id === selectedRoleId)

  async function onFinish(values: {
    name: string
    email?: string
    password?: string
    newPassword?: string
    roleId: string
    shopId?: string
    isActive?: boolean
  }) {
    setLoading(true)
    setError(null)
    try {
      const res = mode === 'create'
        ? await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: values.name,
              email: values.email,
              password: values.password,
              roleId: values.roleId,
              ...(isSuperAdmin && values.shopId ? { shopId: values.shopId } : {}),
            }),
          })
        : await fetch(`/api/admin/users/${initialUser!.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: values.name,
              roleId: values.roleId,
              isActive: values.isActive,
              ...(values.newPassword ? { password: values.newPassword } : {}),
            }),
          })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'บันทึกไม่สำเร็จ')
        return
      }
      router.push('/admin/users')
      router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ padding: '1.5rem 2rem', maxWidth: 560 }}>
      <Title level={4}>{mode === 'create' ? 'เพิ่มผู้ใช้ใหม่' : `แก้ไขผู้ใช้: ${initialUser?.name}`}</Title>
      {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 16 }} />}
      <Card>
        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={
            mode === 'edit' && initialUser
              ? { name: initialUser.name, roleId: initialUser.roleId, isActive: initialUser.isActive }
              : { shopId: currentShopId }
          }
        >
          {mode === 'create' && isSuperAdmin && shops.length > 0 && (
            <Form.Item label="ร้าน" name="shopId" rules={[{ required: true, message: 'กรุณาเลือกร้าน' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={shops.map(s => ({ value: s.id, label: s.name }))}
                onChange={shopId => {
                  setSelectedShopId(shopId)
                  form.setFieldValue('roleId', undefined)
                }}
              />
            </Form.Item>
          )}

          {mode === 'edit' && initialUser && (
            <Form.Item label="Email / ร้าน">
              <Text>{initialUser.email}</Text>
              <Text type="secondary"> — {initialUser.shopName}</Text>
            </Form.Item>
          )}

          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณาระบุชื่อ' }]}>
            <Input />
          </Form.Item>

          {mode === 'create' && (
            <>
              <Form.Item label="Email" name="email" rules={[{ required: true, type: 'email', message: 'กรุณาระบุ Email ให้ถูกต้อง' }]}>
                <Input />
              </Form.Item>
              <Form.Item label="Password" name="password" rules={[{ required: true, min: 8, message: 'อย่างน้อย 8 ตัวอักษร' }]}>
                <Input.Password />
              </Form.Item>
            </>
          )}

          <Form.Item label="Role (1 ผู้ใช้ / 1 Role)" name="roleId" rules={[{ required: true, message: 'กรุณาเลือก Role' }]}>
            <Select
              placeholder="เลือก Role"
              options={assignableRoles.map(r => ({
                value: r.id,
                label: `${r.name} (${r.code})`,
                role: r,
              }))}
              optionRender={option => {
                const role = (option.data as { role: RoleOption }).role
                return (
                  <Space direction="vertical" size={0} style={{ width: '100%' }}>
                    <Space size={6}>
                      <Tag color={role.color} style={{ marginInlineEnd: 0 }}>{role.name}</Tag>
                      <Text type="secondary" style={{ fontSize: 12 }}>{role.permissionCount} สิทธิ์</Text>
                    </Space>
                    {role.description && <Text type="secondary" style={{ fontSize: 12 }}>{role.description}</Text>}
                  </Space>
                )
              }}
            />
          </Form.Item>

          {selectedRole && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message={`ช่องทางเข้าสู่ระบบ: ${selectedRole.loginScope === 'ADMIN' ? 'Email อย่างเดียว' : 'Ref Code + Email'}`}
              description={`ได้รับ ${selectedRole.permissionCount} สิทธิ์${selectedRole.description ? ` — ${selectedRole.description}` : ''}`}
            />
          )}

          {mode === 'edit' && (
            <>
              <Form.Item label="สถานะ" name="isActive" valuePropName="checked">
                <Switch
                  checkedChildren="ใช้งาน"
                  unCheckedChildren="ปิด"
                  disabled={initialUser?.id === currentUserId}
                />
              </Form.Item>
              <Form.Item
                label="Password ใหม่ (เว้นว่างถ้าไม่เปลี่ยน)"
                name="newPassword"
                rules={[{ min: 8, message: 'อย่างน้อย 8 ตัวอักษร' }]}
              >
                <Input.Password placeholder="เว้นว่างถ้าไม่เปลี่ยน" />
              </Form.Item>
            </>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={() => router.back()}>ยกเลิก</Button>
            <Button type="primary" htmlType="submit" loading={loading}>
              {mode === 'create' ? 'เพิ่มผู้ใช้' : 'บันทึก'}
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  )
}

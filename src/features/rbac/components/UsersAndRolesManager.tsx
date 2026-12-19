'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  Form,
  Input,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import {
  CheckCircleFilled,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  LockOutlined,
  MinusOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  ShopOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { ROLE_COLOR_OPTIONS, SYSTEM_ROLE_CODES } from '../permissions'

const { Title, Text } = Typography

export interface ManagedPermission {
  id: string
  code: string
  name: string
  module: string
  description: string | null
  sortOrder: number
}

export interface ManagedRole {
  id: string
  code: string
  name: string
  description: string | null
  color: string
  isSystem: boolean
  loginScope: 'ADMIN' | 'STAFF'
  shopId: string | null
  shopName: string | null
  permissionCodes: string[]
  userCount: number
}

export interface ManagedUser {
  id: string
  name: string
  email: string
  isActive: boolean
  shopId: string
  shop: { name: string }
  roleId: string
  role: {
    id: string
    code: string
    name: string
    color: string
    isSystem: boolean
    loginScope: 'ADMIN' | 'STAFF'
  }
}

interface Props {
  initialUsers: ManagedUser[]
  initialRoles: ManagedRole[]
  permissions: ManagedPermission[]
  currentUserId: string
  currentShopId: string
  isSuperAdmin: boolean
  actorPermissions: string[]
  canViewUsers: boolean
  canManageUsers: boolean
  canViewRoles: boolean
  canManageRoles: boolean
  canManageShops: boolean
}

export function UsersAndRolesManager({
  initialUsers,
  initialRoles,
  permissions,
  currentUserId,
  isSuperAdmin,
  actorPermissions,
  canViewUsers,
  canManageUsers,
  canViewRoles,
  canManageRoles,
  canManageShops,
}: Props) {
  const router = useRouter()
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers)
  const [roles, setRoles] = useState<ManagedRole[]>(initialRoles)
  const [search, setSearch] = useState('')
  const [filterRoleId, setFilterRoleId] = useState<string | undefined>()
  const [filterActive, setFilterActive] = useState<string | undefined>()
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [busyRoleId, setBusyRoleId] = useState<string | null>(null)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<ManagedRole | null>(null)
  const [savingRole, setSavingRole] = useState(false)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([])
  const [form] = Form.useForm()

  const actorPermSet = useMemo(() => new Set(actorPermissions), [actorPermissions])

  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, ManagedPermission[]>()
    for (const perm of permissions) {
      const list = groups.get(perm.module) ?? []
      list.push(perm)
      groups.set(perm.module, list)
    }
    return Array.from(groups.entries()).map(([module, items]) => ({ module, items }))
  }, [permissions])

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter(u => {
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false
      if (filterRoleId && u.roleId !== filterRoleId) return false
      if (filterActive === 'active' && !u.isActive) return false
      if (filterActive === 'inactive' && u.isActive) return false
      return true
    })
  }, [users, search, filterRoleId, filterActive])

  function canEditRole(role: ManagedRole): boolean {
    if (!canManageRoles) return false
    if (role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN) return false
    if (role.shopId === null && !isSuperAdmin) return false
    return true
  }

  function openCreateRole(template?: ManagedRole) {
    setEditingRole(null)
    setRoleError(null)
    const allowedTemplatePerms = template
      ? template.permissionCodes.filter(code => isSuperAdmin || actorPermSet.has(code))
      : []
    setSelectedPermissions(allowedTemplatePerms)
    form.setFieldsValue({
      code: template ? `${template.code}_CUSTOM` : '',
      name: template ? `${template.name} (กำหนดเอง)` : '',
      description: template?.description ?? '',
      color: template?.color ?? 'blue',
      loginScope: template?.loginScope === 'ADMIN' && isSuperAdmin ? 'ADMIN' : 'STAFF',
      isGlobal: false,
    })
    setDrawerOpen(true)
  }

  function openEditRole(role: ManagedRole) {
    setEditingRole(role)
    setRoleError(null)
    setSelectedPermissions([...role.permissionCodes])
    form.setFieldsValue({
      code: role.code,
      name: role.name,
      description: role.description ?? '',
      color: role.color,
      loginScope: role.loginScope,
      isGlobal: role.shopId === null,
    })
    setDrawerOpen(true)
  }

  async function handleSaveRole(values: {
    code: string
    name: string
    description?: string
    color: string
    loginScope: 'ADMIN' | 'STAFF'
    isGlobal?: boolean
  }) {
    setSavingRole(true)
    setRoleError(null)
    try {
      const url = editingRole ? `/api/admin/roles/${editingRole.id}` : '/api/admin/roles'
      const method = editingRole ? 'PATCH' : 'POST'
      const payload = editingRole
        ? {
            name: values.name,
            description: values.description ?? '',
            color: values.color,
            ...(!editingRole.isSystem ? { loginScope: values.loginScope } : {}),
            permissionCodes: selectedPermissions,
          }
        : {
            code: values.code,
            name: values.name,
            description: values.description ?? '',
            color: values.color,
            loginScope: values.loginScope,
            permissionCodes: selectedPermissions,
            ...(isSuperAdmin ? { shopId: values.isGlobal ? null : undefined } : {}),
          }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setRoleError(data.error ?? 'บันทึก Role ไม่สำเร็จ')
        return
      }

      if (editingRole) {
        setRoles(prev => prev.map(r => (r.id === data.id ? data : r)))
        setUsers(prev =>
          prev.map(u =>
            u.roleId === data.id
              ? { ...u, role: { ...u.role, name: data.name, color: data.color, loginScope: data.loginScope } }
              : u,
          ),
        )
        message.success('บันทึกการแก้ไข Role แล้ว')
      } else {
        setRoles(prev => [...prev, data])
        message.success('สร้าง Role ใหม่แล้ว')
      }
      setDrawerOpen(false)
      router.refresh()
    } catch {
      setRoleError('เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setSavingRole(false)
    }
  }

  async function handleDeleteRole(role: ManagedRole) {
    setBusyRoleId(role.id)
    try {
      const res = await fetch(`/api/admin/roles/${role.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        message.error(data.error ?? 'ลบ Role ไม่สำเร็จ')
        return
      }
      setRoles(prev => prev.filter(r => r.id !== role.id))
      message.success('ลบ Role แล้ว')
      router.refresh()
    } catch {
      message.error('เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setBusyRoleId(null)
    }
  }

  async function handleToggleUserActive(user: ManagedUser, nextActive: boolean) {
    setBusyUserId(user.id)
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        message.error(data.error ?? 'อัปเดตสถานะไม่สำเร็จ')
        return
      }
      setUsers(prev => prev.map(u => (u.id === user.id ? data : u)))
      message.success(nextActive ? 'เปิดใช้งานบัญชีแล้ว' : 'ปิดใช้งานบัญชีแล้ว')
    } catch {
      message.error('เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleDeleteUser(user: ManagedUser) {
    setBusyUserId(user.id)
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        message.error(data.error ?? 'ลบผู้ใช้ไม่สำเร็จ')
        return
      }
      setUsers(prev => prev.filter(u => u.id !== user.id))
      setRoles(prev => prev.map(r => (r.id === user.roleId ? { ...r, userCount: Math.max(0, r.userCount - 1) } : r)))
      message.success('ลบผู้ใช้แล้ว')
      router.refresh()
    } catch {
      message.error('เกิดข้อผิดพลาดในการเชื่อมต่อ')
    } finally {
      setBusyUserId(null)
    }
  }

  function toggleModulePermissions(moduleItems: ManagedPermission[]) {
    const editableCodes = moduleItems
      .map(p => p.code)
      .filter(code => isSuperAdmin || actorPermSet.has(code))
    const allSelected = editableCodes.length > 0 && editableCodes.every(code => selectedPermissions.includes(code))
    setSelectedPermissions(prev => {
      if (allSelected) return prev.filter(code => !editableCodes.includes(code))
      return Array.from(new Set([...prev, ...editableCodes]))
    })
  }

  const userColumns = [
    {
      title: 'ชื่อ',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: ManagedUser) => (
        <Space size={6}>
          <span style={{ fontWeight: 500 }}>{name}</span>
          {record.id === currentUserId && <Tag color="cyan">คุณ</Tag>}
        </Space>
      ),
    },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    ...(isSuperAdmin
      ? [{ title: 'ร้าน', key: 'shop', render: (_: unknown, r: ManagedUser) => r.shop.name }]
      : []),
    {
      title: 'Role',
      key: 'role',
      render: (_: unknown, record: ManagedUser) => (
        <Space size={4} wrap>
          <Tag color={record.role.color}>{record.role.name}</Tag>
          <Text type="secondary" style={{ fontSize: 12 }}>{record.role.code}</Text>
        </Space>
      ),
    },
    {
      title: 'ช่องทาง Login',
      key: 'loginScope',
      render: (_: unknown, record: ManagedUser) => (
        <Tag color={record.role.loginScope === 'ADMIN' ? 'volcano' : 'geekblue'}>
          {record.role.loginScope === 'ADMIN' ? 'Email อย่างเดียว' : 'Ref Code + Email'}
        </Tag>
      ),
    },
    {
      title: 'สถานะ',
      key: 'isActive',
      render: (_: unknown, record: ManagedUser) =>
        canManageUsers ? (
          <Switch
            size="small"
            checked={record.isActive}
            loading={busyUserId === record.id}
            disabled={record.id === currentUserId || (record.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !isSuperAdmin)}
            checkedChildren="ใช้งาน"
            unCheckedChildren="ปิด"
            onChange={checked => handleToggleUserActive(record, checked)}
          />
        ) : (
          <Tag color={record.isActive ? 'green' : 'default'}>
            {record.isActive ? 'ใช้งาน' : 'ปิดใช้งาน'}
          </Tag>
        ),
    },
    ...(canManageUsers
      ? [{
          title: 'จัดการ',
          key: 'actions',
          render: (_: unknown, record: ManagedUser) => {
            const locked = record.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !isSuperAdmin
            return (
              <Space size={4}>
                <Link href={`/admin/users/${record.id}/edit`}>
                  <Button size="small" icon={<EditOutlined />} disabled={locked}>
                    แก้ไข
                  </Button>
                </Link>
                {record.id !== currentUserId && !locked && (
                  <Popconfirm
                    title={`ลบผู้ใช้ "${record.name}"?`}
                    description="การลบไม่สามารถย้อนกลับได้"
                    okText="ลบ"
                    cancelText="ยกเลิก"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDeleteUser(record)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />} loading={busyUserId === record.id} />
                  </Popconfirm>
                )}
              </Space>
            )
          },
        }]
      : []),
  ]

  const roleColumns = [
    {
      title: 'Role',
      key: 'name',
      render: (_: unknown, role: ManagedRole) => (
        <Space direction="vertical" size={2}>
          <Space size={6} wrap>
            <Tag color={role.color} style={{ marginInlineEnd: 0 }}>{role.name}</Tag>
            <Text code style={{ fontSize: 12 }}>{role.code}</Text>
            {role.isSystem ? (
              <Tag icon={<LockOutlined />} color="processing">ระบบ</Tag>
            ) : (
              <Tag color="green">{role.shopName ? `ร้าน: ${role.shopName}` : 'ส่วนกลาง'}</Tag>
            )}
          </Space>
          {role.description && <Text type="secondary" style={{ fontSize: 12 }}>{role.description}</Text>}
        </Space>
      ),
    },
    {
      title: 'ช่องทาง Login',
      dataIndex: 'loginScope',
      key: 'loginScope',
      width: 150,
      render: (scope: 'ADMIN' | 'STAFF') => (
        <Tag color={scope === 'ADMIN' ? 'volcano' : 'geekblue'}>
          {scope === 'ADMIN' ? 'Email อย่างเดียว' : 'Ref Code + Email'}
        </Tag>
      ),
    },
    {
      title: 'สิทธิ์ (Permissions)',
      key: 'permissions',
      width: 140,
      render: (_: unknown, role: ManagedRole) => (
        <Badge
          count={`${role.permissionCodes.length}/${permissions.length}`}
          style={{
            backgroundColor: role.permissionCodes.length === permissions.length ? '#16a34a' : '#2563eb',
          }}
        />
      ),
    },
    {
      title: 'ผู้ใช้',
      dataIndex: 'userCount',
      key: 'userCount',
      width: 90,
      render: (count: number) => `${count} คน`,
    },
    {
      title: 'จัดการ',
      key: 'actions',
      width: 220,
      render: (_: unknown, role: ManagedRole) => {
        const editable = canEditRole(role)
        const deletable = canManageRoles && !role.isSystem && (isSuperAdmin || role.shopId !== null) && role.userCount === 0
        return (
          <Space size={4} wrap>
            {editable && (
              <Button size="small" icon={<EditOutlined />} onClick={() => openEditRole(role)}>
                แก้ไขสิทธิ์
              </Button>
            )}
            {canManageRoles && (
              <Tooltip title="คัดลอกเป็น Role ใหม่ของร้าน">
                <Button size="small" icon={<CopyOutlined />} onClick={() => openCreateRole(role)}>
                  คัดลอก
                </Button>
              </Tooltip>
            )}
            {canManageRoles && !role.isSystem && (isSuperAdmin || role.shopId !== null) && (
              <Popconfirm
                title={`ลบ Role "${role.name}"?`}
                description={role.userCount > 0 ? `ยังมีผู้ใช้ ${role.userCount} คนใช้ Role นี้อยู่` : 'การลบไม่สามารถย้อนกลับได้'}
                okText="ลบ"
                cancelText="ยกเลิก"
                okButtonProps={{ danger: true, disabled: !deletable }}
                onConfirm={() => handleDeleteRole(role)}
              >
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  disabled={!deletable}
                  loading={busyRoleId === role.id}
                />
              </Popconfirm>
            )}
          </Space>
        )
      },
    },
  ]

  const matrixRows = useMemo(() => {
    const rows: Array<
      | { key: string; isHeader: true; module: string }
      | (ManagedPermission & { key: string; isHeader: false })
    > = []
    for (const group of groupedPermissions) {
      rows.push({ key: `header-${group.module}`, isHeader: true, module: group.module })
      for (const perm of group.items) {
        rows.push({ ...perm, key: perm.code, isHeader: false })
      }
    }
    return rows
  }, [groupedPermissions])

  const matrixColumns = [
    {
      title: 'หมวด / สิทธิ์ (Permission)',
      key: 'permission',
      fixed: 'left' as const,
      width: 280,
      render: (_: unknown, row: (typeof matrixRows)[number]) => {
        if (row.isHeader) {
          return <Text strong style={{ color: 'var(--text)' }}>{row.module}</Text>
        }
        return (
          <div style={{ paddingLeft: 12 }}>
            <div>{row.name}</div>
            <Text type="secondary" code style={{ fontSize: 11 }}>{row.code}</Text>
          </div>
        )
      },
    },
    ...roles.map(role => ({
      title: (
        <div style={{ textAlign: 'center' }}>
          <Tag color={role.color} style={{ marginInlineEnd: 0 }}>{role.name}</Tag>
        </div>
      ),
      key: role.id,
      width: 130,
      align: 'center' as const,
      render: (_: unknown, row: (typeof matrixRows)[number]) => {
        if (row.isHeader) return null
        const granted = role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN || role.permissionCodes.includes(row.code)
        return granted
          ? <CheckCircleFilled style={{ color: '#16a34a', fontSize: 16 }} />
          : <MinusOutlined style={{ color: '#cbd5e1' }} />
      },
    })),
  ]

  const tabs = [
    ...(canViewUsers
      ? [{
          key: 'users',
          label: (
            <span>
              <TeamOutlined /> ผู้ใช้งาน ({users.length})
            </span>
          ),
          children: (
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', marginBottom: 16 }}>
                <Space wrap>
                  <Input
                    allowClear
                    placeholder="ค้นหาชื่อ หรือ Email..."
                    prefix={<SearchOutlined />}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{ width: 240 }}
                  />
                  <Select
                    allowClear
                    placeholder="กรองตาม Role"
                    value={filterRoleId}
                    onChange={setFilterRoleId}
                    style={{ width: 200 }}
                    options={roles.map(r => ({ value: r.id, label: `${r.name} (${r.code})` }))}
                  />
                  <Select
                    allowClear
                    placeholder="สถานะ"
                    value={filterActive}
                    onChange={setFilterActive}
                    style={{ width: 130 }}
                    options={[
                      { value: 'active', label: 'ใช้งาน' },
                      { value: 'inactive', label: 'ปิดใช้งาน' },
                    ]}
                  />
                </Space>
                <Space wrap>
                  {canManageShops && (
                    <Link href="/admin/shops">
                      <Button icon={<ShopOutlined />}>ร้านและสาขา</Button>
                    </Link>
                  )}
                  {canManageUsers && (
                    <Link href="/admin/users/new">
                      <Button type="primary" icon={<PlusOutlined />}>เพิ่มผู้ใช้</Button>
                    </Link>
                  )}
                </Space>
              </div>
              <Table
                dataSource={filteredUsers}
                columns={userColumns}
                rowKey="id"
                scroll={{ x: 'max-content' }}
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
              />
            </div>
          ),
        }]
      : []),
    ...(canViewRoles
      ? [{
          key: 'roles',
          label: (
            <span>
              <SafetyCertificateOutlined /> Role &amp; Permission ({roles.length})
            </span>
          ),
          children: (
            <Space direction="vertical" size={20} style={{ width: '100%' }}>
              <Card
                title="รายการ Role (1 User : 1 Role)"
                extra={
                  canManageRoles && (
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreateRole()}>
                      สร้าง Role ใหม่
                    </Button>
                  )
                }
              >
                <Table
                  dataSource={roles}
                  columns={roleColumns}
                  rowKey="id"
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                />
              </Card>

              <Card
                title="ตารางสิทธิ์ (Permission Matrix — 1 Role : Many Permissions)"
                extra={<Text type="secondary">มีทั้งหมด {permissions.length} สิทธิ์</Text>}
              >
                <Table
                  dataSource={matrixRows}
                  columns={matrixColumns}
                  rowKey="key"
                  size="small"
                  bordered
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                  rowClassName={row => (row.isHeader ? 'rbac-matrix-header-row' : '')}
                />
              </Card>
            </Space>
          ),
        }]
      : []),
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>จัดการผู้ใช้งานและสิทธิ์ (RBAC)</Title>
        <Text type="secondary">กำหนดบทบาทแบบ 1 ผู้ใช้ต่อ 1 Role และกำหนดหลายสิทธิ์ (Permissions) ต่อ 1 Role</Text>
      </div>

      <Card>
        <Tabs items={tabs} defaultActiveKey={canViewUsers ? 'users' : 'roles'} />
      </Card>

      <Drawer
        title={editingRole ? `แก้ไข Role: ${editingRole.name}` : 'สร้าง Role ใหม่'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={620}
        destroyOnClose
        extra={
          <Space>
            <Button onClick={() => setDrawerOpen(false)}>ยกเลิก</Button>
            <Button type="primary" loading={savingRole} onClick={() => form.submit()}>
              บันทึก
            </Button>
          </Space>
        }
      >
        {roleError && <Alert message={roleError} type="error" showIcon style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={handleSaveRole}>
          <Form.Item
            label="ชื่อ Role (แสดงผล)"
            name="name"
            rules={[{ required: true, message: 'กรุณาระบุชื่อ Role' }]}
          >
            <Input placeholder="เช่น พนักงานต้อนรับ, แคชเชียร์, ช่างสี" maxLength={60} />
          </Form.Item>

          <Form.Item
            label="รหัส Role (Code)"
            name="code"
            tooltip="ใช้ตัวอักษรภาษาอังกฤษพิมพ์ใหญ่ ตัวเลข หรือ _ เช่น CASHIER"
            rules={[
              { required: true, message: 'กรุณาระบุรหัส Role' },
              { pattern: /^[A-Za-z0-9_]{2,40}$/, message: 'ใช้ A-Z, 0-9 หรือ _ (2-40 ตัวอักษร)' },
            ]}
          >
            <Input placeholder="CASHIER" disabled={Boolean(editingRole)} maxLength={40} />
          </Form.Item>

          <Form.Item label="คำอธิบาย" name="description">
            <Input.TextArea rows={2} placeholder="อธิบายหน้าที่ของ Role นี้สั้นๆ" maxLength={200} />
          </Form.Item>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item label="สีป้ายกำกับ" name="color">
              <Select
                options={ROLE_COLOR_OPTIONS.map(c => ({
                  value: c.value,
                  label: <Tag color={c.value}>{c.label}</Tag>,
                }))}
              />
            </Form.Item>

            <Form.Item
              label="ช่องทางเข้าสู่ระบบ"
              name="loginScope"
              tooltip="ADMIN ใช้ Email อย่างเดียว / STAFF ใช้ Ref Code ของร้าน + Email"
            >
              <Radio.Group disabled={editingRole?.isSystem}>
                <Radio value="STAFF">Ref Code + Email</Radio>
                <Radio value="ADMIN">Email อย่างเดียว</Radio>
              </Radio.Group>
            </Form.Item>
          </div>

          {isSuperAdmin && !editingRole && (
            <Form.Item
              label="ขอบเขต Role"
              name="isGlobal"
              valuePropName="checked"
              tooltip="Role ส่วนกลางใช้ได้กับทุกร้าน"
            >
              <Switch checkedChildren="ส่วนกลางทุกร้าน" unCheckedChildren="เฉพาะร้านนี้" />
            </Form.Item>
          )}

          <Divider orientation="left">
            กำหนดสิทธิ์ ({selectedPermissions.length}/{permissions.length})
          </Divider>

          {!isSuperAdmin && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="คุณสามารถเลือกกำหนดได้เฉพาะสิทธิ์ที่บัญชีของคุณมีอยู่เท่านั้น"
            />
          )}

          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {groupedPermissions.map(group => {
              const editableCodes = group.items
                .map(p => p.code)
                .filter(code => isSuperAdmin || actorPermSet.has(code))
              const allChecked = editableCodes.length > 0 && editableCodes.every(code => selectedPermissions.includes(code))
              const someChecked = editableCodes.some(code => selectedPermissions.includes(code))

              return (
                <Card
                  key={group.module}
                  size="small"
                  title={
                    <Checkbox
                      checked={allChecked}
                      indeterminate={someChecked && !allChecked}
                      disabled={editableCodes.length === 0}
                      onChange={() => toggleModulePermissions(group.items)}
                    >
                      {group.module}
                    </Checkbox>
                  }
                >
                  <Space direction="vertical" size={8} style={{ width: '100%' }}>
                    {group.items.map(perm => {
                      const allowedToToggle = isSuperAdmin || actorPermSet.has(perm.code)
                      const checked = selectedPermissions.includes(perm.code)
                      return (
                        <Checkbox
                          key={perm.code}
                          checked={checked}
                          disabled={!allowedToToggle}
                          onChange={e => {
                            const next = e.target.checked
                            setSelectedPermissions(prev =>
                              next ? Array.from(new Set([...prev, perm.code])) : prev.filter(c => c !== perm.code),
                            )
                          }}
                        >
                          <div>
                            <span>{perm.name}</span>{' '}
                            <Text type="secondary" code style={{ fontSize: 11 }}>{perm.code}</Text>
                          </div>
                          {perm.description && (
                            <Text type="secondary" style={{ fontSize: 12 }}>{perm.description}</Text>
                          )}
                        </Checkbox>
                      )
                    })}
                  </Space>
                </Card>
              )
            })}
          </Space>
        </Form>
      </Drawer>
    </div>
  )
}

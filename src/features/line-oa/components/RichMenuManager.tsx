'use client'

import { useMemo, useRef, useState } from 'react'
import {
  Alert, Button, Card, Divider, Empty, Form, Input, Modal, Popconfirm, Select,
  Space, Spin, Tag, Typography, Upload, message,
} from 'antd'
import {
  CloudUploadOutlined, DeleteOutlined, EditOutlined, PictureOutlined,
  PlusOutlined, StarFilled, StarOutlined,
} from '@ant-design/icons'
import {
  createRichMenuDraft, deleteRichMenuById, listRichMenus, syncRichMenuToLine,
  unsetDefaultRichMenu, updateRichMenuDraft, type RichMenuDTO,
} from '../rich-menu.actions'
import { MAX_CHAT_BAR_TEXT_LENGTH, RICH_MENU_LAYOUTS, findLayout } from '../rich-menu'
import RichMenuGrid from './RichMenuGrid'

type AreaForm = { type: 'uri' | 'message' | 'postback'; label?: string; uri?: string; text?: string; data?: string; displayText?: string }
type MenuForm = { name: string; chatBarText: string; layoutKey: string; areas: AreaForm[] }

const ACTION_TYPES = [
  { value: 'uri', label: 'เปิดลิงก์ (URI)' },
  { value: 'message', label: 'ส่งข้อความแทนผู้ใช้' },
  { value: 'postback', label: 'Postback (ส่งข้อมูลให้บอท)' },
]

function blankAreas(count: number): AreaForm[] {
  return Array.from({ length: count }, () => ({ type: 'uri' as const }))
}

/** Flattens a stored menu back into the shape the form edits. */
function toFormValues(menu: RichMenuDTO): MenuForm {
  const layout = findLayout(menu.layoutKey)
  const areas = layout.bounds.map((_, i) => {
    const action = menu.areas[i]?.action
    if (!action) return { type: 'uri' as const }
    switch (action.type) {
      case 'uri': return { type: 'uri' as const, label: action.label, uri: action.uri }
      case 'message': return { type: 'message' as const, label: action.label, text: action.text }
      case 'postback': return { type: 'postback' as const, label: action.label, data: action.data, displayText: action.displayText }
    }
  })
  return { name: menu.name, chatBarText: menu.chatBarText, layoutKey: menu.layoutKey, areas }
}

export default function RichMenuManager({ initial, hasAccessToken }: {
  initial: RichMenuDTO[]
  hasAccessToken: boolean
}) {
  const [menus, setMenus] = useState(initial)
  const [editing, setEditing] = useState<RichMenuDTO | null>(null)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [activeCell, setActiveCell] = useState(0)
  const [form] = Form.useForm<MenuForm>()
  const uploadingFor = useRef<string | null>(null)

  const layoutKey = Form.useWatch('layoutKey', form)
  const layout = useMemo(() => findLayout(layoutKey || 'full-6'), [layoutKey])

  async function refresh() {
    try { setMenus(await listRichMenus()) } catch { /* keep what we have */ }
  }

  function openCreate() {
    setEditing(null)
    setCreating(true)
    setActiveCell(0)
    form.setFieldsValue({
      name: '', chatBarText: 'เมนู', layoutKey: 'full-6', areas: blankAreas(6),
    })
  }

  function openEdit(menu: RichMenuDTO) {
    setEditing(menu)
    setCreating(false)
    setActiveCell(0)
    form.setFieldsValue(toFormValues(menu))
  }

  function closeEditor() {
    setEditing(null)
    setCreating(false)
    form.resetFields()
  }

  /** Keeps the per-cell forms in step when the layout's cell count changes. */
  function onLayoutChange(key: string) {
    const next = findLayout(key)
    const current = form.getFieldValue('areas') as AreaForm[] | undefined
    const resized = Array.from({ length: next.bounds.length },
      (_, i) => current?.[i] ?? { type: 'uri' as const })
    form.setFieldsValue({ areas: resized })
    setActiveCell(0)
  }

  async function onFinish(values: MenuForm) {
    setSaving(true)
    try {
      const result = editing
        ? await updateRichMenuDraft(editing.id, values)
        : await createRichMenuDraft(values)
      if (!result.ok) { message.error(result.error); return }
      message.success(editing ? 'บันทึกเมนูแล้ว' : 'สร้างเมนูแล้ว')
      await refresh()
      closeEditor()
    } catch {
      message.error('บันทึกไม่สำเร็จ กรุณาลองใหม่')
    } finally {
      setSaving(false)
    }
  }

  async function uploadImage(menu: RichMenuDTO, file: File) {
    uploadingFor.current = menu.id
    setBusyId(menu.id)
    try {
      const body = new FormData()
      body.append('image', file)
      const res = await fetch(`/api/admin/rich-menus/${menu.id}/image`, { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) { message.error(data.error ?? 'อัปโหลดไม่สำเร็จ'); return }
      message.success('อัปโหลดรูปแล้ว')
      await refresh()
    } catch {
      message.error('อัปโหลดไม่สำเร็จ')
    } finally {
      uploadingFor.current = null
      setBusyId(null)
    }
  }

  async function run(id: string, fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusyId(id)
    try {
      const result = await fn()
      if (!result.ok) { message.error(result.error ?? 'ดำเนินการไม่สำเร็จ'); return }
      message.success(success)
      await refresh()
    } catch {
      message.error('ดำเนินการไม่สำเร็จ')
    } finally {
      setBusyId(null)
    }
  }

  const editorOpen = creating || editing !== null

  return (
    <Card style={{ maxWidth: 980, margin: '24px auto' }}>
      <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
        <div>
          <Typography.Title level={3} style={{ marginTop: 0, marginBottom: 4 }}>Rich Menu</Typography.Title>
          <Typography.Text type="secondary">เมนูที่แสดงด้านล่างหน้าแชท LINE ของอู่</Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>สร้างเมนู</Button>
      </Space>

      {!hasAccessToken && (
        <Alert
          type="warning" showIcon style={{ marginTop: 16 }}
          message="ยังไม่ได้ตั้งค่า Channel Access Token"
          description="สร้างและแก้ไขเมนูได้ แต่จะส่งขึ้น LINE ไม่ได้จนกว่าจะกรอก Access Token ที่หน้า Setup LINE OA"
        />
      )}

      <Divider />

      {menus.length === 0 ? (
        <Empty description="ยังไม่มี Rich Menu" />
      ) : (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          {menus.map(menu => {
            const menuLayout = findLayout(menu.layoutKey)
            const busy = busyId === menu.id
            return (
              <Card key={menu.id} size="small" style={{ borderRadius: 12 }}>
                <Space align="start" size={16} style={{ width: '100%' }} wrap>
                  <div style={{ width: 260, flex: '0 0 260px' }}>
                    <RichMenuGrid layout={menuLayout} imageUrl={menu.imageUrl} />
                  </div>
                  <div style={{ flex: 1, minWidth: 260 }}>
                    <Space wrap size={8} style={{ marginBottom: 8 }}>
                      <Typography.Text strong style={{ fontSize: 16 }}>{menu.name}</Typography.Text>
                      {menu.isDefault && <Tag color="gold" icon={<StarFilled />}>ค่าเริ่มต้น</Tag>}
                      {menu.lineRichMenuId
                        ? <Tag color="green">ส่งขึ้น LINE แล้ว</Tag>
                        : <Tag>ยังไม่ได้ส่งขึ้น LINE</Tag>}
                      {!menu.imageFilename && <Tag color="orange">ยังไม่มีรูป</Tag>}
                    </Space>
                    <div style={{ color: 'var(--muted, #888)', fontSize: 13, marginBottom: 10 }}>
                      <div>แถบเมนู: {menu.chatBarText}</div>
                      <div>{menuLayout.label} · {menu.sizeWidth}×{menu.sizeHeight} พิกเซล</div>
                      {menu.lastSyncedAt && <div>ซิงก์ล่าสุด: {new Date(menu.lastSyncedAt).toLocaleString('th-TH')}</div>}
                    </div>

                    <Space wrap size={8}>
                      <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(menu)} disabled={busy}>
                        แก้ไข
                      </Button>
                      <Upload
                        accept="image/jpeg,image/png"
                        showUploadList={false}
                        beforeUpload={file => { void uploadImage(menu, file as File); return false }}
                      >
                        <Button size="small" icon={<PictureOutlined />} disabled={busy}>
                          {menu.imageFilename ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}
                        </Button>
                      </Upload>
                      <Button
                        size="small" type="primary" icon={<CloudUploadOutlined />}
                        disabled={busy || !menu.imageFilename || !hasAccessToken}
                        onClick={() => run(menu.id, () => syncRichMenuToLine(menu.id, false), 'ส่งขึ้น LINE แล้ว')}
                      >
                        ส่งขึ้น LINE
                      </Button>
                      {menu.isDefault ? (
                        <Button
                          size="small" icon={<StarOutlined />} disabled={busy || !hasAccessToken}
                          onClick={() => run(menu.id, () => unsetDefaultRichMenu(menu.id), 'ยกเลิกค่าเริ่มต้นแล้ว')}
                        >
                          ยกเลิกค่าเริ่มต้น
                        </Button>
                      ) : (
                        <Button
                          size="small" icon={<StarFilled />}
                          disabled={busy || !menu.imageFilename || !hasAccessToken}
                          onClick={() => run(menu.id, () => syncRichMenuToLine(menu.id, true), 'ตั้งเป็นเมนูเริ่มต้นแล้ว')}
                        >
                          ตั้งเป็นค่าเริ่มต้น
                        </Button>
                      )}
                      <Popconfirm
                        title="ลบเมนูนี้?"
                        description="จะถูกลบออกจาก LINE ด้วย"
                        okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}
                        onConfirm={() => run(menu.id, () => deleteRichMenuById(menu.id), 'ลบเมนูแล้ว')}
                      >
                        <Button size="small" danger icon={<DeleteOutlined />} disabled={busy}>ลบ</Button>
                      </Popconfirm>
                      {busy && <Spin size="small" />}
                    </Space>
                  </div>
                </Space>
              </Card>
            )
          })}
        </Space>
      )}

      <Modal
        open={editorOpen}
        title={editing ? `แก้ไข: ${editing.name}` : 'สร้าง Rich Menu'}
        onCancel={closeEditor}
        onOk={() => form.submit()}
        okText="บันทึก"
        cancelText="ยกเลิก"
        confirmLoading={saving}
        width={860}
        destroyOnHidden
      >
        {editing && editing.lineRichMenuId && (
          <Alert
            type="info" showIcon style={{ marginBottom: 16 }}
            message="แก้ไขแล้วต้องส่งขึ้น LINE ใหม่"
            description="LINE ไม่อนุญาตให้แก้เมนูที่สร้างไปแล้ว ระบบจะสร้างตัวใหม่แทนและลบตัวเก่าให้ตอนกดส่งขึ้น LINE"
          />
        )}
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Space size={16} align="start" style={{ width: '100%' }} wrap>
            <div style={{ width: 320, flex: '0 0 320px' }}>
              <Form.Item label="เลย์เอาต์" name="layoutKey" rules={[{ required: true }]}>
                <Select
                  options={RICH_MENU_LAYOUTS.map(l => ({ value: l.key, label: l.label }))}
                  onChange={onLayoutChange}
                />
              </Form.Item>
              <RichMenuGrid
                layout={layout}
                imageUrl={editing?.imageUrl}
                activeIndex={activeCell}
                onSelect={setActiveCell}
              />
              <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
                คลิกที่ช่องเพื่อแก้การกระทำของช่องนั้น · รูปต้องมีขนาด {layout.width}×{layout.height} พิกเซล ไม่เกิน 1 MB
              </Typography.Text>
            </div>

            <div style={{ flex: 1, minWidth: 320 }}>
              <Form.Item label="ชื่อเมนู (เห็นเฉพาะในระบบ)" name="name" rules={[{ required: true, message: 'กรุณาระบุชื่อเมนู' }]}>
                <Input maxLength={300} />
              </Form.Item>
              <Form.Item
                label="ข้อความบนแถบเมนู"
                name="chatBarText"
                rules={[{ required: true, message: 'กรุณาระบุข้อความบนแถบเมนู' }]}
                extra={`สูงสุด ${MAX_CHAT_BAR_TEXT_LENGTH} ตัวอักษร`}
              >
                <Input maxLength={MAX_CHAT_BAR_TEXT_LENGTH} showCount />
              </Form.Item>

              <Divider orientation="left" style={{ marginTop: 8 }}>ช่องที่ {activeCell + 1}</Divider>
              {layout.bounds.map((_, i) => (
                <div key={i} style={{ display: i === activeCell ? 'block' : 'none' }}>
                  <Form.Item label="ประเภทการกระทำ" name={['areas', i, 'type']} rules={[{ required: true }]}>
                    <Select options={ACTION_TYPES} />
                  </Form.Item>
                  <Form.Item noStyle shouldUpdate={(prev, next) => prev.areas?.[i]?.type !== next.areas?.[i]?.type}>
                    {() => {
                      const type = form.getFieldValue(['areas', i, 'type']) as AreaForm['type']
                      if (type === 'message') {
                        return (
                          <Form.Item label="ข้อความที่จะถูกส่ง" name={['areas', i, 'text']} rules={[{ required: true, message: 'กรุณาระบุข้อความ' }]}>
                            <Input maxLength={300} placeholder="เช่น นัดหมายซ่อม" />
                          </Form.Item>
                        )
                      }
                      if (type === 'postback') {
                        return (
                          <>
                            <Form.Item label="Postback data" name={['areas', i, 'data']} rules={[{ required: true, message: 'กรุณาระบุ data' }]}>
                              <Input maxLength={300} placeholder="เช่น action=book&amp;step=1" />
                            </Form.Item>
                            <Form.Item label="ข้อความที่แสดงในแชท (ไม่บังคับ)" name={['areas', i, 'displayText']}>
                              <Input maxLength={300} />
                            </Form.Item>
                          </>
                        )
                      }
                      return (
                        <Form.Item
                          label="ลิงก์" name={['areas', i, 'uri']}
                          rules={[{ required: true, message: 'กรุณาระบุลิงก์' }]}
                          extra="ขึ้นต้นด้วย https://, http://, tel: หรือ line://"
                        >
                          <Input maxLength={1000} placeholder="https://..." />
                        </Form.Item>
                      )
                    }}
                  </Form.Item>
                  <Form.Item label="ป้ายกำกับ (ไม่บังคับ)" name={['areas', i, 'label']}>
                    <Input maxLength={20} />
                  </Form.Item>
                </div>
              ))}
            </div>
          </Space>
        </Form>
      </Modal>
    </Card>
  )
}

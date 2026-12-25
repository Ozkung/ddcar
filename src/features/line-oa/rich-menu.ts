import { BusinessError } from '@/features/shared/transactions'

/* ─── LINE platform constraints ────────────────────────────────────────────
 * https://developers.line.biz/en/reference/messaging-api/#rich-menu-object
 */
export const MAX_AREAS = 20
export const MAX_NAME_LENGTH = 300
export const MAX_CHAT_BAR_TEXT_LENGTH = 14
export const MAX_IMAGE_BYTES = 1024 * 1024
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png'] as const

export type RichMenuBounds = { x: number; y: number; width: number; height: number }

export type RichMenuAction =
  | { type: 'uri'; label?: string; uri: string }
  | { type: 'message'; label?: string; text: string }
  | { type: 'postback'; label?: string; data: string; displayText?: string }

export type RichMenuArea = { bounds: RichMenuBounds; action: RichMenuAction }

export type RichMenuLayout = {
  key: string
  label: string
  width: number
  height: number
  /** Cell rectangles, in reading order. */
  bounds: RichMenuBounds[]
}

/** Splits a size into `cols`×`rows` cells, giving the remainder to the last cell. */
function grid(width: number, height: number, cols: number, rows: number): RichMenuBounds[] {
  const cellWidth = Math.floor(width / cols)
  const cellHeight = Math.floor(height / rows)
  const bounds: RichMenuBounds[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      bounds.push({
        x: col * cellWidth,
        y: row * cellHeight,
        // Absorb the rounding remainder so the cells tile the image exactly.
        width: col === cols - 1 ? width - cellWidth * (cols - 1) : cellWidth,
        height: row === rows - 1 ? height - cellHeight * (rows - 1) : cellHeight,
      })
    }
  }
  return bounds
}

const LARGE = { width: 2500, height: 1686 }
const COMPACT = { width: 2500, height: 843 }

export const RICH_MENU_LAYOUTS: readonly RichMenuLayout[] = [
  { key: 'full-6', label: 'เต็ม · 6 ช่อง (3×2)', ...LARGE, bounds: grid(LARGE.width, LARGE.height, 3, 2) },
  { key: 'full-4', label: 'เต็ม · 4 ช่อง (2×2)', ...LARGE, bounds: grid(LARGE.width, LARGE.height, 2, 2) },
  { key: 'full-3', label: 'เต็ม · 3 ช่อง (แนวตั้ง)', ...LARGE, bounds: grid(LARGE.width, LARGE.height, 3, 1) },
  { key: 'full-2', label: 'เต็ม · 2 ช่อง (แนวตั้ง)', ...LARGE, bounds: grid(LARGE.width, LARGE.height, 2, 1) },
  { key: 'full-1', label: 'เต็ม · 1 ช่อง', ...LARGE, bounds: grid(LARGE.width, LARGE.height, 1, 1) },
  { key: 'compact-3', label: 'ครึ่ง · 3 ช่อง', ...COMPACT, bounds: grid(COMPACT.width, COMPACT.height, 3, 1) },
  { key: 'compact-2', label: 'ครึ่ง · 2 ช่อง', ...COMPACT, bounds: grid(COMPACT.width, COMPACT.height, 2, 1) },
  { key: 'compact-1', label: 'ครึ่ง · 1 ช่อง', ...COMPACT, bounds: grid(COMPACT.width, COMPACT.height, 1, 1) },
]

export function findLayout(key: string): RichMenuLayout {
  const layout = RICH_MENU_LAYOUTS.find(l => l.key === key)
  if (!layout) throw new BusinessError('ไม่พบเลย์เอาต์ที่เลือก', 422)
  return layout
}

/* ─── Validation ───────────────────────────────────────────────────────────── */

const URI_SCHEMES = ['http://', 'https://', 'tel:', 'line://', 'https://line.me/']

function validateAction(action: unknown, index: number): RichMenuAction {
  if (!action || typeof action !== 'object') throw new BusinessError(`ช่องที่ ${index + 1}: ไม่ได้ตั้งค่าการกระทำ`, 422)
  const a = action as Record<string, unknown>
  const label = typeof a.label === 'string' && a.label.trim() ? a.label.trim().slice(0, 20) : undefined

  switch (a.type) {
    case 'uri': {
      const uri = typeof a.uri === 'string' ? a.uri.trim() : ''
      if (!uri) throw new BusinessError(`ช่องที่ ${index + 1}: กรุณาระบุลิงก์`, 422)
      if (uri.length > 1000) throw new BusinessError(`ช่องที่ ${index + 1}: ลิงก์ยาวเกินไป`, 422)
      if (!URI_SCHEMES.some(s => uri.toLowerCase().startsWith(s))) {
        throw new BusinessError(`ช่องที่ ${index + 1}: ลิงก์ต้องขึ้นต้นด้วย https://, http://, tel: หรือ line://`, 422)
      }
      return { type: 'uri', label, uri }
    }
    case 'message': {
      const text = typeof a.text === 'string' ? a.text.trim() : ''
      if (!text) throw new BusinessError(`ช่องที่ ${index + 1}: กรุณาระบุข้อความ`, 422)
      if (text.length > 300) throw new BusinessError(`ช่องที่ ${index + 1}: ข้อความยาวเกิน 300 ตัวอักษร`, 422)
      return { type: 'message', label, text }
    }
    case 'postback': {
      const data = typeof a.data === 'string' ? a.data.trim() : ''
      if (!data) throw new BusinessError(`ช่องที่ ${index + 1}: กรุณาระบุ postback data`, 422)
      if (data.length > 300) throw new BusinessError(`ช่องที่ ${index + 1}: postback data ยาวเกิน 300 ตัวอักษร`, 422)
      const displayText = typeof a.displayText === 'string' && a.displayText.trim()
        ? a.displayText.trim().slice(0, 300)
        : undefined
      return { type: 'postback', label, data, displayText }
    }
    default:
      throw new BusinessError(`ช่องที่ ${index + 1}: ประเภทการกระทำไม่ถูกต้อง`, 422)
  }
}

export type RichMenuInput = {
  name?: string
  chatBarText?: string
  layoutKey?: string
  selected?: boolean
  /** One entry per layout cell, in the layout's own order. */
  areas?: unknown
}

export type ValidatedRichMenu = {
  name: string
  chatBarText: string
  layoutKey: string
  selected: boolean
  sizeWidth: number
  sizeHeight: number
  areas: RichMenuArea[]
}

export function validateRichMenu(input: RichMenuInput): ValidatedRichMenu {
  const name = input.name?.trim()
  if (!name) throw new BusinessError('กรุณาระบุชื่อเมนู', 422)
  if (name.length > MAX_NAME_LENGTH) throw new BusinessError(`ชื่อเมนูยาวเกิน ${MAX_NAME_LENGTH} ตัวอักษร`, 422)

  const chatBarText = input.chatBarText?.trim()
  if (!chatBarText) throw new BusinessError('กรุณาระบุข้อความบนแถบเมนู', 422)
  // LINE counts characters, not bytes, so Thai text gets the full 14.
  if ([...chatBarText].length > MAX_CHAT_BAR_TEXT_LENGTH) {
    throw new BusinessError(`ข้อความบนแถบเมนูยาวเกิน ${MAX_CHAT_BAR_TEXT_LENGTH} ตัวอักษร`, 422)
  }

  const layout = findLayout(input.layoutKey ?? '')

  if (!Array.isArray(input.areas)) throw new BusinessError('ข้อมูลช่องเมนูไม่ถูกต้อง', 422)
  if (input.areas.length !== layout.bounds.length) {
    throw new BusinessError(`เลย์เอาต์นี้ต้องมี ${layout.bounds.length} ช่อง`, 422)
  }
  if (layout.bounds.length > MAX_AREAS) throw new BusinessError(`ช่องเมนูเกิน ${MAX_AREAS} ช่อง`, 422)

  // Bounds come from the layout, never from the client: the image is a fixed
  // grid, so letting the caller supply rectangles only invites invalid menus.
  const areas: RichMenuArea[] = layout.bounds.map((bounds, i) => ({
    bounds,
    action: validateAction((input.areas as unknown[])[i], i),
  }))

  return {
    name,
    chatBarText,
    layoutKey: layout.key,
    selected: Boolean(input.selected),
    sizeWidth: layout.width,
    sizeHeight: layout.height,
    areas,
  }
}

/** Shapes a stored menu into the body LINE's create-rich-menu endpoint expects. */
export function toLinePayload(menu: {
  name: string
  chatBarText: string
  selected: boolean
  sizeWidth: number
  sizeHeight: number
  areas: RichMenuArea[]
}) {
  return {
    size: { width: menu.sizeWidth, height: menu.sizeHeight },
    selected: menu.selected,
    name: menu.name,
    chatBarText: menu.chatBarText,
    areas: menu.areas.map(area => ({ bounds: area.bounds, action: area.action })),
  }
}

/** Reads areas back out of the Json column, tolerating rows written by hand. */
export function parseAreas(value: unknown): RichMenuArea[] {
  if (!Array.isArray(value)) return []
  return value.filter((a): a is RichMenuArea =>
    Boolean(a) && typeof a === 'object' && 'bounds' in a && 'action' in a)
}

/**
 * Reads width and height straight from the file header.
 *
 * LINE rejects a rich menu whose image does not match the declared size, and the
 * error comes back only after the menu has already been created, so check here.
 * Done by hand because the project ships no image library.
 */
export function readImageDimensions(buffer: Buffer, type: string): { width: number; height: number } | null {
  if (type === 'image/png') {
    // PNG: 8-byte signature, then an IHDR chunk whose data starts at offset 16.
    if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47) return null
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
  }

  // JPEG: walk the segment markers to the first start-of-frame.
  if (buffer.length < 4 || buffer.readUInt16BE(0) !== 0xffd8) return null
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) return null
    const marker = buffer[offset + 1]!
    const length = buffer.readUInt16BE(offset + 2)
    // SOF0-SOF15, excluding the DHT/JPG/DAC markers that share the range.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) }
    }
    if (length < 2) return null
    offset += 2 + length
  }
  return null
}

import {
  MAX_AREAS,
  MAX_CHAT_BAR_TEXT_LENGTH,
  RICH_MENU_LAYOUTS,
  findLayout,
  parseAreas,
  readImageDimensions,
  toLinePayload,
  validateRichMenu,
} from '../rich-menu'
import { BusinessError } from '@/features/shared/transactions'

const uri = { type: 'uri', uri: 'https://example.com' }

function areasFor(key: string, action: unknown = uri) {
  return findLayout(key).bounds.map(() => action)
}

function base(overrides: Record<string, unknown> = {}) {
  return { name: 'เมนูหลัก', chatBarText: 'เมนู', layoutKey: 'full-6', areas: areasFor('full-6'), ...overrides }
}

describe('layouts', () => {
  it.each(RICH_MENU_LAYOUTS.map(l => [l.key, l]))('%s tiles its image exactly', (_key, layout) => {
    const area = layout.bounds.reduce((sum, b) => sum + b.width * b.height, 0)
    expect(area).toBe(layout.width * layout.height)
  })

  it.each(RICH_MENU_LAYOUTS.map(l => [l.key, l]))('%s stays inside the image', (_key, layout) => {
    for (const b of layout.bounds) {
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width).toBeLessThanOrEqual(layout.width)
      expect(b.y + b.height).toBeLessThanOrEqual(layout.height)
    }
  })

  it.each(RICH_MENU_LAYOUTS.map(l => [l.key, l]))('%s satisfies LINE size limits', (_key, layout) => {
    // https://developers.line.biz/en/reference/messaging-api/#rich-menu-object
    expect(layout.width).toBeGreaterThanOrEqual(800)
    expect(layout.width).toBeLessThanOrEqual(2500)
    expect(layout.height).toBeGreaterThanOrEqual(250)
    expect(layout.width / layout.height).toBeGreaterThanOrEqual(1.45)
    expect(layout.bounds.length).toBeLessThanOrEqual(MAX_AREAS)
  })

  it('rejects an unknown layout', () => {
    expect(() => findLayout('nope')).toThrow(BusinessError)
  })
})

describe('validateRichMenu', () => {
  it('accepts a complete menu and takes bounds from the layout', () => {
    const result = validateRichMenu(base())
    expect(result.sizeWidth).toBe(2500)
    expect(result.sizeHeight).toBe(1686)
    expect(result.areas).toHaveLength(6)
    expect(result.areas[0]!.bounds).toEqual(findLayout('full-6').bounds[0])
  })

  it('ignores bounds supplied by the caller', () => {
    const result = validateRichMenu(base({
      areas: areasFor('full-6', { type: 'uri', uri: 'https://example.com', bounds: { x: 9, y: 9, width: 9, height: 9 } }),
    }))
    for (const [i, area] of result.areas.entries()) {
      expect(area.bounds).toEqual(findLayout('full-6').bounds[i])
    }
  })

  it('requires a name and a chat bar text', () => {
    expect(() => validateRichMenu(base({ name: '  ' }))).toThrow('กรุณาระบุชื่อเมนู')
    expect(() => validateRichMenu(base({ chatBarText: '' }))).toThrow('กรุณาระบุข้อความบนแถบเมนู')
  })

  it('counts chat bar text in characters, not bytes', () => {
    const fourteenThai = 'ก'.repeat(MAX_CHAT_BAR_TEXT_LENGTH)
    expect(validateRichMenu(base({ chatBarText: fourteenThai })).chatBarText).toBe(fourteenThai)
    expect(() => validateRichMenu(base({ chatBarText: 'ก'.repeat(MAX_CHAT_BAR_TEXT_LENGTH + 1) })))
      .toThrow('ยาวเกิน')
  })

  it('requires exactly one area per layout cell', () => {
    expect(() => validateRichMenu(base({ areas: areasFor('full-4') }))).toThrow('ต้องมี 6 ช่อง')
    expect(() => validateRichMenu(base({ areas: 'nope' }))).toThrow('ข้อมูลช่องเมนูไม่ถูกต้อง')
  })

  it('names the offending cell in the error', () => {
    const areas = areasFor('full-6')
    areas[2] = { type: 'uri', uri: '' }
    expect(() => validateRichMenu(base({ areas }))).toThrow('ช่องที่ 3')
  })

  describe('actions', () => {
    it('accepts the schemes LINE allows', () => {
      for (const u of ['https://a.test', 'http://a.test', 'tel:0812345678', 'line://app/123']) {
        expect(() => validateRichMenu(base({ areas: areasFor('full-6', { type: 'uri', uri: u }) }))).not.toThrow()
      }
    })

    it('rejects other schemes', () => {
      for (const u of ['javascript:alert(1)', 'ftp://a.test', 'a.test']) {
        expect(() => validateRichMenu(base({ areas: areasFor('full-6', { type: 'uri', uri: u }) })))
          .toThrow('ต้องขึ้นต้นด้วย')
      }
    })

    it('accepts message and postback actions', () => {
      const message = validateRichMenu(base({ areas: areasFor('full-6', { type: 'message', text: 'สวัสดี' }) }))
      expect(message.areas[0]!.action).toEqual({ type: 'message', label: undefined, text: 'สวัสดี' })

      const postback = validateRichMenu(base({
        areas: areasFor('full-6', { type: 'postback', data: 'action=book', displayText: 'จองคิว' }),
      }))
      expect(postback.areas[0]!.action).toMatchObject({ type: 'postback', data: 'action=book', displayText: 'จองคิว' })
    })

    it('rejects an unknown or missing action type', () => {
      expect(() => validateRichMenu(base({ areas: areasFor('full-6', { type: 'switch' }) }))).toThrow('ประเภทการกระทำ')
      expect(() => validateRichMenu(base({ areas: areasFor('full-6', null) }))).toThrow('ไม่ได้ตั้งค่าการกระทำ')
    })

    it('enforces the text length caps', () => {
      expect(() => validateRichMenu(base({ areas: areasFor('full-6', { type: 'message', text: 'x'.repeat(301) }) })))
        .toThrow('ยาวเกิน 300')
      expect(() => validateRichMenu(base({ areas: areasFor('full-6', { type: 'postback', data: 'x'.repeat(301) }) })))
        .toThrow('ยาวเกิน 300')
    })
  })
})

describe('toLinePayload', () => {
  it('produces the rich menu object LINE documents', () => {
    const menu = validateRichMenu(base({ layoutKey: 'compact-2', areas: areasFor('compact-2'), selected: true }))
    const payload = toLinePayload(menu)
    expect(payload).toEqual({
      size: { width: 2500, height: 843 },
      selected: true,
      name: 'เมนูหลัก',
      chatBarText: 'เมนู',
      areas: [
        { bounds: { x: 0, y: 0, width: 1250, height: 843 }, action: { type: 'uri', label: undefined, uri: 'https://example.com' } },
        { bounds: { x: 1250, y: 0, width: 1250, height: 843 }, action: { type: 'uri', label: undefined, uri: 'https://example.com' } },
      ],
    })
  })
})

describe('parseAreas', () => {
  it('returns stored areas and drops malformed rows', () => {
    expect(parseAreas([{ bounds: {}, action: {} }, null, 'x', { action: {} }])).toHaveLength(1)
    expect(parseAreas(undefined)).toEqual([])
    expect(parseAreas({})).toEqual([])
  })
})

describe('readImageDimensions', () => {
  function png(width: number, height: number): Buffer {
    const b = Buffer.alloc(24)
    b.writeUInt32BE(0x89504e47, 0)      // signature
    b.writeUInt32BE(0x0d0a1a0a, 4)
    b.writeUInt32BE(width, 16)          // IHDR width
    b.writeUInt32BE(height, 20)         // IHDR height
    return b
  }

  /** JPEG with one filler segment before the SOF0, to exercise marker walking. */
  function jpeg(width: number, height: number, marker = 0xc0): Buffer {
    const filler = Buffer.alloc(2 + 6)
    filler.writeUInt8(0xff, 0); filler.writeUInt8(0xe0, 1)  // APP0
    filler.writeUInt16BE(6, 2)
    const sof = Buffer.alloc(2 + 9)
    sof.writeUInt8(0xff, 0); sof.writeUInt8(marker, 1)
    sof.writeUInt16BE(9, 2)
    sof.writeUInt8(8, 4)                                    // precision
    sof.writeUInt16BE(height, 5)
    sof.writeUInt16BE(width, 7)
    return Buffer.concat([Buffer.from([0xff, 0xd8]), filler, sof])
  }

  it('reads PNG dimensions from IHDR', () => {
    expect(readImageDimensions(png(2500, 1686), 'image/png')).toEqual({ width: 2500, height: 1686 })
  })

  it('reads JPEG dimensions by walking to the start-of-frame', () => {
    expect(readImageDimensions(jpeg(2500, 843), 'image/jpeg')).toEqual({ width: 2500, height: 843 })
  })

  it.each([0xc1, 0xc2, 0xc9])('accepts SOF variant 0x%s', (marker) => {
    expect(readImageDimensions(jpeg(2500, 1686, marker), 'image/jpeg')).toEqual({ width: 2500, height: 1686 })
  })

  it.each([0xc4, 0xc8, 0xcc])('does not mistake marker 0x%s for a frame header', (marker) => {
    // DHT, JPG and DAC share the 0xc0-0xcf range but carry no dimensions.
    expect(readImageDimensions(jpeg(2500, 1686, marker), 'image/jpeg')).toBeNull()
  })

  it('rejects a file whose signature does not match its declared type', () => {
    expect(readImageDimensions(jpeg(2500, 1686), 'image/png')).toBeNull()
    expect(readImageDimensions(png(2500, 1686), 'image/jpeg')).toBeNull()
  })

  it('rejects truncated input instead of reading past the end', () => {
    expect(readImageDimensions(Buffer.alloc(4), 'image/png')).toBeNull()
    expect(readImageDimensions(Buffer.from([0xff, 0xd8]), 'image/jpeg')).toBeNull()
    expect(readImageDimensions(Buffer.alloc(0), 'image/jpeg')).toBeNull()
  })
})

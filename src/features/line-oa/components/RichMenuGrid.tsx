'use client'

import type { RichMenuLayout } from '../rich-menu'

/**
 * Scale drawing of a layout's cells, optionally over the uploaded image, so the
 * shop can see which cell is which before wiring up its action.
 */
export default function RichMenuGrid({
  layout, imageUrl, activeIndex, onSelect,
}: {
  layout: RichMenuLayout
  imageUrl?: string | null
  activeIndex?: number
  onSelect?: (index: number) => void
}) {
  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: `${layout.width} / ${layout.height}`,
        border: '1px solid var(--border, #d9d9d9)',
        borderRadius: 8,
        overflow: 'hidden',
        background: imageUrl ? `center/cover no-repeat url(${imageUrl})` : 'var(--surface, #fafafa)',
      }}
    >
      {layout.bounds.map((b, i) => {
        const active = activeIndex === i
        return (
          <button
            key={i}
            type="button"
            onClick={onSelect ? () => onSelect(i) : undefined}
            aria-label={`ช่องที่ ${i + 1}`}
            style={{
              position: 'absolute',
              left: `${(b.x / layout.width) * 100}%`,
              top: `${(b.y / layout.height) * 100}%`,
              width: `${(b.width / layout.width) * 100}%`,
              height: `${(b.height / layout.height) * 100}%`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: active ? '2px solid #2563eb' : '1px dashed rgba(37, 99, 235, 0.55)',
              background: active ? 'rgba(37, 99, 235, 0.22)' : 'rgba(37, 99, 235, 0.06)',
              color: '#1d4ed8',
              font: '600 15px/1 system-ui, sans-serif',
              cursor: onSelect ? 'pointer' : 'default',
              padding: 0,
            }}
          >
            {i + 1}
          </button>
        )
      })}
    </div>
  )
}

import { ImageResponse } from 'next/og'

export const runtime = 'edge'

export const alt = 'Arbor: see how your codebase fits together'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const NODES = [
  { label: 'orders', top: 130 },
  { label: 'billing', top: 390 },
]

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          backgroundColor: '#f7f8f7',
          color: '#18201c',
          padding: '0 80px',
          position: 'relative',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28, width: 660 }}>
          <div style={{ display: 'flex', fontSize: 34, color: '#1a6644' }}>Arbor</div>
          <div style={{ display: 'flex', fontSize: 72, lineHeight: 1.08, letterSpacing: -2 }}>
            See how your codebase fits together
          </div>
          <div style={{ display: 'flex', fontSize: 28, lineHeight: 1.4, color: '#555e59' }}>
            Maps a GitHub repository and tells you what to fix first.
          </div>
        </div>
        <svg width="200" height="260" viewBox="0 0 200 260" style={{ position: 'absolute', right: 120, top: 185 }}>
          <path d="M70 20 C20 80 20 150 70 205" stroke="#d97706" strokeWidth="5" fill="none" />
          <path d="M130 205 C180 150 180 80 130 20" stroke="#d97706" strokeWidth="5" fill="none" />
        </svg>
        {NODES.map(({ label, top }) => (
          <div
            key={label}
            style={{
              position: 'absolute',
              right: 100,
              top,
              width: 240,
              height: 90,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 34,
              backgroundColor: '#ffffff',
              border: '4px solid #d97706',
              borderRadius: 12,
            }}
          >
            {label}
          </div>
        ))}
      </div>
    ),
    size
  )
}

'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
]
const RELATIVE_LIMIT_MS = 30 * 86_400_000

function relative(date: Date): string | null {
  const elapsed = Date.now() - date.getTime()
  if (elapsed < 0 || elapsed > RELATIVE_LIMIT_MS) return null
  const unit = UNITS.find(([, ms]) => elapsed >= ms)
  return unit ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.floor(elapsed / unit[1]), unit[0]) : 'just now'
}

interface LocalTimeProps {
  value: string | Date
  dateOnly?: boolean
  /** "2 hours ago" for the last 30 days, with the exact time on hover. */
  ago?: boolean
}

/** Reader's locale and time zone after hydration; UTC in the server HTML, so both renders match. */
export function LocalTime({ value, dateOnly = false, ago = false }: LocalTimeProps) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  const date = new Date(value)
  const locale = hydrated ? undefined : 'en-US'
  const options = hydrated ? undefined : { timeZone: 'UTC' }
  const exact = date.toLocaleString(locale, options)
  const day = date.toLocaleDateString(locale, options)
  return (
    <time dateTime={date.toISOString()} title={ago && hydrated ? exact : undefined}>
      {ago ? ((hydrated && relative(date)) || day) : dateOnly ? day : exact}
    </time>
  )
}

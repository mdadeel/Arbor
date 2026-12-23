'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Keeps server-rendered lists current while a scan is queued or running. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, 8000)
    return () => window.clearInterval(interval)
  }, [active, router])
  return null
}

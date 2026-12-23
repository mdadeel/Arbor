'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, type ButtonProps } from '@/components/ui/button'

interface CopyButtonProps extends Omit<ButtonProps, 'onClick' | 'children'> {
  /** Built on click, so long text is not generated on every render. */
  getText: () => string
  label: string
  copiedLabel?: string
}

export function CopyButton({ getText, label, copiedLabel = 'Copied', variant = 'outline', size = 'sm', ...props }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const timer = window.setTimeout(() => setState('idle'), 2500)
    return () => window.clearTimeout(timer)
  }, [state])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getText())
      setState('copied')
    } catch {
      setState('failed')
    }
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={handleCopy} {...props}>
      {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">
        {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy blocked by browser' : label}
      </span>
    </Button>
  )
}

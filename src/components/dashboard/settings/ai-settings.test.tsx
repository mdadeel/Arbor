import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const hoisted = vi.hoisted(() => ({
  settingsData: {
    provider: 'openai' as 'openai' | 'anthropic',
    model: 'gpt-4o-mini',
    hasOpenaiKey: false,
    hasAnthropicKey: false,
  },
  invalidate: vi.fn(),
  saveMutation: vi.fn(),
  testMutation: vi.fn(),
  lastSaveOptions: null as null | { onSuccess?: (data: unknown) => void; onError?: (err: Error) => void },
  lastTestOptions: null as null | { onSuccess?: (data: unknown) => void; onError?: (err: Error) => void },
}))

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({ ai: { settings: { invalidate: hoisted.invalidate } } }),
    ai: {
      settings: {
        useQuery: () => ({ data: hoisted.settingsData, isLoading: false }),
      },
      saveSettings: {
        useMutation: (options: typeof hoisted.lastSaveOptions) => {
          hoisted.lastSaveOptions = options
          return {
            mutate: hoisted.saveMutation,
            isPending: false,
            error: null,
          }
        },
      },
      testConnection: {
        useMutation: (options: typeof hoisted.lastTestOptions) => {
          hoisted.lastTestOptions = options
          return {
            mutate: hoisted.testMutation,
            isPending: false,
            error: null,
          }
        },
      },
    },
  },
}))

import { AiSettings } from './ai-settings'

afterEach(() => {
  cleanup()
  hoisted.invalidate.mockReset()
  hoisted.saveMutation.mockReset()
  hoisted.testMutation.mockReset()
})

describe('AiSettings', () => {
  it('explains the privacy boundary and saves a key write-only', () => {
    render(<AiSettings />)

    expect(screen.getByText(/never changes scores, findings, or exports/i)).toBeDefined()
    expect(screen.getByText(/No API key saved for OpenAI/i)).toBeDefined()

    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-secret-123' } })
    fireEvent.click(screen.getByText('Save AI settings'))

    expect(hoisted.saveMutation).toHaveBeenCalledWith({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: 'sk-secret-123',
    })
  })

  it('saves provider/model changes without resending an empty key', () => {
    render(<AiSettings />)

    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'anthropic' } })
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'claude-3-5-sonnet-latest' } })
    fireEvent.click(screen.getByText('Save AI settings'))

    expect(hoisted.saveMutation).toHaveBeenCalledWith({
      provider: 'anthropic',
      model: 'claude-3-5-sonnet-latest',
    })
  })

  it('can clear a saved key and test the connection', () => {
    hoisted.settingsData = {
      provider: 'openai',
      model: 'gpt-4o-mini',
      hasOpenaiKey: true,
      hasAnthropicKey: false,
    }
    render(<AiSettings />)

    expect(screen.getByText(/API key saved for OpenAI/i)).toBeDefined()

    fireEvent.click(screen.getByText('Test connection'))
    expect(hoisted.testMutation).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('Remove saved key'))
    expect(hoisted.saveMutation).toHaveBeenCalledWith({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: '',
    })
  })
})

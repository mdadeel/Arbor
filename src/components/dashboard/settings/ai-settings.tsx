'use client'

import { useEffect, useState } from 'react'
import { Key, Loader2, PlugZap, Sparkles } from 'lucide-react'
import { trpc } from '@/lib/trpc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AI_MODELS,
  AI_PROVIDERS,
  AI_PROVIDER_LABELS,
  DEFAULT_AI_MODEL,
  type AiProvider,
} from '@/lib/ai-models'

export function AiSettings() {
  const utils = trpc.useUtils()
  const settingsQuery = trpc.ai.settings.useQuery()
  const settings = settingsQuery.data

  const [provider, setProvider] = useState<AiProvider>('openai')
  const [model, setModel] = useState<string>(DEFAULT_AI_MODEL.openai)
  const [apiKey, setApiKey] = useState('')
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!settings) return
    const nextProvider = settings.provider ?? 'openai'
    setProvider(nextProvider)
    setModel(settings.model ?? DEFAULT_AI_MODEL[nextProvider])
  }, [settings])

  const saveSettings = trpc.ai.saveSettings.useMutation({
    onSuccess: () => {
      utils.ai.settings.invalidate()
      setApiKey('')
      setFeedback({ kind: 'ok', text: 'AI settings saved.' })
    },
    onError: (error) => setFeedback({ kind: 'error', text: error.message }),
  })
  const testConnection = trpc.ai.testConnection.useMutation({
    onSuccess: (data) => {
      setFeedback({ kind: 'ok', text: `Connection works (${data.provider} · ${data.model}).` })
    },
    onError: (error) => setFeedback({ kind: 'error', text: error.message }),
  })

  const hasKey = provider === 'openai' ? settings?.hasOpenaiKey : settings?.hasAnthropicKey
  const models = AI_MODELS[provider]

  const handleProviderChange = (next: AiProvider) => {
    setProvider(next)
    setModel(DEFAULT_AI_MODEL[next])
    setFeedback(null)
  }

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    setFeedback(null)
    const payload: { provider: AiProvider; model: string; apiKey?: string } = { provider, model }
    const trimmed = apiKey.trim()
    if (trimmed) payload.apiKey = trimmed
    saveSettings.mutate(payload)
  }

  const handleClearKey = () => {
    setFeedback(null)
    setApiKey('')
    saveSettings.mutate({ provider, model, apiKey: '' })
  }

  return (
    <Card className="border-border">
      <CardHeader className="pb-4">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          AI Advisor (Bring Your Own Key)
        </CardTitle>
        <CardDescription className="text-xs leading-relaxed">
          Add an OpenAI or Anthropic API key to request optional fix suggestions and an action plan. The AI advisor is
          advisory only: AI output never changes scores, findings, or exports.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-lg border border-border/70 bg-background/50 p-3 text-xs leading-relaxed text-muted-foreground">
          When you ask for a suggestion, Arbor sends only finding metadata (rule, category, severity, title, detail,
          file, recommendation) or the report summary (scores, selected metrics, top finding metadata) to your selected
          provider. No source code or evidence values are sent. Keys are encrypted at rest and are write-only in this
          interface. Responses are cached with the report.
        </p>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ai-provider" className="text-xs">
                Provider
              </Label>
              <select
                id="ai-provider"
                value={provider}
                onChange={(event) => handleProviderChange(event.target.value as AiProvider)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {AI_PROVIDERS.map((item) => (
                  <option key={item} value={item}>
                    {AI_PROVIDER_LABELS[item]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-model" className="text-xs">
                Model
              </Label>
              <select
                id="ai-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {models.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-api-key" className="text-xs">
              API key
            </Label>
            <Input
              id="ai-api-key"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="Paste a new key to save (stored encrypted, never shown again)"
              className="h-9 text-xs font-mono"
            />
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Key className="h-3 w-3" aria-hidden="true" />
              {hasKey ? 'API key saved' : 'No API key saved'} for {AI_PROVIDER_LABELS[provider]}.
            </p>
          </div>

          {feedback && (
            <p
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={
                feedback.kind === 'error'
                  ? 'rounded-lg border border-red-500/30 bg-red-500/5 p-2.5 text-xs text-red-600 dark:text-red-300'
                  : 'rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs text-emerald-600 dark:text-emerald-300'
              }
            >
              {feedback.text}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={saveSettings.isPending} className="h-8 gap-1.5 text-xs">
              {saveSettings.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Save AI settings
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testConnection.isPending || !hasKey}
              onClick={() => {
                setFeedback(null)
                testConnection.mutate()
              }}
              className="h-8 gap-1.5 text-xs"
            >
              {testConnection.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Test connection
            </Button>
            {hasKey && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saveSettings.isPending}
                onClick={handleClearKey}
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
              >
                Remove saved key
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

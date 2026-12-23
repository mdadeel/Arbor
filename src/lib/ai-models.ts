/** Allowlisted AI models (BYOK). Shared between server validation and the settings UI. */
export const AI_MODELS = {
  openai: ['gpt-4o-mini', 'gpt-4o'],
  anthropic: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest'],
} as const

export type AiProvider = keyof typeof AI_MODELS

export const AI_PROVIDERS: readonly AiProvider[] = ['openai', 'anthropic']

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
}

export const DEFAULT_AI_MODEL: Record<AiProvider, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
}

export function providerForModel(model: string | null | undefined): AiProvider | null {
  if (!model) return null
  for (const provider of AI_PROVIDERS) {
    if ((AI_MODELS[provider] as readonly string[]).includes(model)) return provider
  }
  return null
}

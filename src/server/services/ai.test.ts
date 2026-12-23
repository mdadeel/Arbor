import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    project: { findFirst: vi.fn() },
    analysis: { findFirst: vi.fn() },
    findingSuppression: { findMany: vi.fn() },
    aiSuggestion: { findUnique: vi.fn(), count: vi.fn(), upsert: vi.fn() },
  },
}))

vi.mock('@/lib/crypto', () => ({
  encrypt: vi.fn((value: string) => `enc:${value}`),
  decrypt: vi.fn((value: string) => value.replace(/^enc:/, '')),
}))

import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { decrypt, encrypt } from '@/lib/crypto'
import {
  findingSuggestion,
  getAiSettings,
  reportPlan,
  saveAiSettings,
  testAiConnection,
} from './ai'

const project = {
  id: 'p1',
  slug: 'proj',
  userId: 'u1',
  repoUrl: 'https://github.com/o/r',
  repoFullName: 'o/r',
  defaultBranch: 'main',
  name: 'Proj',
  repoPrivate: false,
}

const finding = {
  id: 'secret-github-token-src/a.ts-12',
  ruleId: 'secret-github-token',
  category: 'security',
  severity: 'critical',
  title: 'Possible GitHub token committed',
  detail: 'A value matching this pattern was found.',
  recommendation: 'Rotate the token and remove it from source.',
  evidence: ['DO_NOT_SEND_THIS_EVIDENCE'],
  file: 'src/a.ts',
  line: 12,
}

const suggestion = {
  verdict: 'likely_issue',
  summary: 'The token looks real.',
  steps: ['Rotate the token', 'Remove it from source'],
  exampleFix: 'const token = process.env.GITHUB_TOKEN',
  caveats: ['Verify the token is revoked.'],
}

const analysis = {
  id: 'a1',
  overallScore: 70,
  architectureScore: 80,
  techDebtScore: 60,
  performanceScore: 65,
  documentationScore: 50,
  securityScore: 40,
  designSystemScore: 70,
  metrics: { files: 10, loc: 1200, components: 3, hooks: 2, anyTypes: 1, consoleLogs: 0 },
  findings: [finding],
}

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status })
}

function openAiResponse(output: unknown) {
  return jsonResponse({ choices: [{ message: { content: JSON.stringify(output) } }] })
}

function anthropicResponse(output: unknown) {
  return jsonResponse({ content: [{ type: 'text', text: JSON.stringify(output) }] })
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(prisma.project.findFirst).mockResolvedValue(project as never)
  vi.mocked(prisma.analysis.findFirst).mockResolvedValue(analysis as never)
  vi.mocked(prisma.findingSuppression.findMany).mockResolvedValue([] as never)
  vi.mocked(prisma.aiSuggestion.findUnique).mockResolvedValue(null)
  vi.mocked(prisma.aiSuggestion.count).mockResolvedValue(0)
  vi.mocked(prisma.aiSuggestion.upsert).mockResolvedValue({} as never)
  vi.mocked(prisma.user.findUnique).mockResolvedValue({
    openaiApiKey: 'enc:sk-test',
    anthropicApiKey: null,
    aiModel: 'gpt-4o-mini',
  } as never)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AI settings', () => {
  it('returns key presence booleans without ciphertext and resolves a provider', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      openaiApiKey: null,
      anthropicApiKey: 'enc:sk-ant-test',
      aiModel: null,
    } as never)

    const settings = await getAiSettings('u1')

    expect(settings).toEqual({
      provider: 'anthropic',
      model: 'claude-3-5-haiku-latest',
      hasOpenaiKey: false,
      hasAnthropicKey: true,
    })
    expect(JSON.stringify(settings)).not.toContain('sk-ant')
  })

  it('reports the provider that requests use when the saved model has no key', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      openaiApiKey: 'enc:sk-test',
      anthropicApiKey: null,
      aiModel: 'claude-3-5-haiku-latest',
    } as never)
    fetchMock.mockResolvedValueOnce(openAiResponse({ ok: true }))

    const used = await testAiConnection('u1')

    expect(used.provider).toBe('openai')
    expect(await getAiSettings('u1')).toMatchObject({ provider: used.provider, model: used.model })
  })

  it('encrypts a saved key, leaves keys untouched when omitted, and clears with an empty string', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      openaiApiKey: 'enc:sk-test',
      anthropicApiKey: 'enc:sk-ant',
      aiModel: 'gpt-4o',
    } as never)

    await saveAiSettings('u1', { provider: 'openai', model: 'gpt-4o', apiKey: '  sk-new  ' })
    expect(encrypt).toHaveBeenCalledWith('sk-new')
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { aiModel: 'gpt-4o', openaiApiKey: 'enc:sk-new' },
    })

    await saveAiSettings('u1', { provider: 'openai', model: 'gpt-4o-mini' })
    expect(prisma.user.update).toHaveBeenLastCalledWith({
      where: { id: 'u1' },
      data: { aiModel: 'gpt-4o-mini' },
    })

    await saveAiSettings('u1', { provider: 'anthropic', model: 'claude-3-5-haiku-latest', apiKey: '' })
    expect(prisma.user.update).toHaveBeenLastCalledWith({
      where: { id: 'u1' },
      data: { aiModel: 'claude-3-5-haiku-latest', anthropicApiKey: null },
    })
  })

  it('rejects models outside the allowlist for the selected provider', async () => {
    await expect(
      saveAiSettings('u1', { provider: 'openai', model: 'claude-3-5-haiku-latest' })
    ).rejects.toBeInstanceOf(TRPCError)
    expect(prisma.user.update).not.toHaveBeenCalled()
  })
})

describe('findingSuggestion', () => {
  it('sends metadata only, validates output, and caches by input hash', async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse(suggestion))

    const first = await findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })

    expect(first).toMatchObject({
      output: suggestion,
      provider: 'openai',
      model: 'gpt-4o-mini',
      cached: false,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer sk-test')
    expect(decrypt).toHaveBeenCalledWith('enc:sk-test')
    const body = JSON.parse(init.body)
    expect(body.model).toBe('gpt-4o-mini')
    const userMessage = body.messages[1].content as string
    expect(userMessage).toContain('<untrusted_data>')
    expect(userMessage).toContain('secret-github-token')
    expect(userMessage).not.toContain('DO_NOT_SEND_THIS_EVIDENCE')
    expect(body.messages[0].content).toContain('untrusted data')

    const stored = vi.mocked(prisma.aiSuggestion.upsert).mock.calls[0][0].create
    expect(stored).toMatchObject({
      userId: 'u1',
      analysisId: 'a1',
      kind: 'finding',
      findingKey: expect.stringMatching(new RegExp(`^${finding.id}:[0-9a-f]{64}$`)),
      provider: 'openai',
      model: 'gpt-4o-mini',
    })

    vi.mocked(prisma.aiSuggestion.findUnique).mockResolvedValueOnce(stored as never)
    const second = await findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    expect(second).toMatchObject({ output: suggestion, cached: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('uses the Anthropic message API when an Anthropic model is selected', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      openaiApiKey: 'enc:sk-test',
      anthropicApiKey: 'enc:sk-ant-test',
      aiModel: 'claude-3-5-haiku-latest',
    } as never)
    fetchMock.mockResolvedValueOnce(anthropicResponse(suggestion))

    const result = await findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })

    expect(result).toMatchObject({ provider: 'anthropic', model: 'claude-3-5-haiku-latest' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(init.headers['x-api-key']).toBe('sk-ant-test')
    expect(init.headers['anthropic-version']).toBe('2023-06-01')
  })

  it('rejects when no API key is configured', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      openaiApiKey: null,
      anthropicApiKey: null,
      aiModel: null,
    } as never)

    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects when the finding is not in the report or is suppressed', async () => {
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: 'missing' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    vi.mocked(prisma.findingSuppression.findMany).mockResolvedValueOnce([
      { ruleId: 'secret-github-token', file: '' },
    ] as never)
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('enforces the hourly request budget before calling the provider', async () => {
    vi.mocked(prisma.aiSuggestion.count).mockResolvedValueOnce(20)

    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stores one row per model, so switching models still counts toward the hourly budget', async () => {
    for (const aiModel of ['gpt-4o-mini', 'gpt-4o']) {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        openaiApiKey: 'enc:sk-test',
        anthropicApiKey: null,
        aiModel,
      } as never)
      fetchMock.mockResolvedValueOnce(openAiResponse(suggestion))
      await findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    }

    const keys = vi
      .mocked(prisma.aiSuggestion.upsert)
      .mock.calls.map(([args]) => args.where.analysisId_kind_findingKey?.findingKey)
    expect(new Set(keys).size).toBe(2)
  })

  it('stops downloading an oversized provider response', async () => {
    let chunks = 0
    const body = new ReadableStream({
      pull(controller) {
        chunks += 1
        if (chunks > 1000) controller.close()
        else controller.enqueue(new Uint8Array(10_000).fill(32))
      },
    })
    fetchMock.mockResolvedValueOnce(new Response(body))

    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY', message: expect.stringContaining('large') })
    expect(chunks).toBeLessThan(50)
  })

  it('reads fenced JSON and rejects an unclosed fence quickly', async () => {
    const reply = (content: string) => jsonResponse({ choices: [{ message: { content } }] })
    fetchMock.mockResolvedValueOnce(reply('```json\n' + JSON.stringify(suggestion) + '\n```'))
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).resolves.toMatchObject({ output: suggestion })

    fetchMock.mockResolvedValueOnce(reply('```' + ' '.repeat(2_000) + 'x'))
    const started = performance.now()
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY' })
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('maps provider auth failures and malformed output to typed errors', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'bad key' } }, 401))
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    fetchMock.mockResolvedValueOnce(openAiResponse({ verdict: 'maybe', summary: '', steps: [] }))
    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY' })
    expect(prisma.aiSuggestion.upsert).not.toHaveBeenCalled()
  })

  it('times out slow provider requests', async () => {
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
      expect(init.signal).toBeInstanceOf(AbortSignal)
      const error = new Error('aborted')
      error.name = 'AbortError'
      return Promise.reject(error)
    })

    await expect(
      findingSuggestion('u1', 'proj', { analysisId: 'a1', findingId: finding.id })
    ).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
})

describe('reportPlan', () => {
  const plan = {
    summary: 'Focus on credentials first.',
    priorities: [{ title: 'Remove committed token', why: 'Credential exposure', firstStep: 'Rotate token' }],
    refactorIdeas: ['Split large files'],
    quickWins: ['Delete dead export'],
  }

  it('sends scores and top finding metadata without evidence and caches the plan', async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse(plan))

    const result = await reportPlan('u1', 'proj', { analysisId: 'a1' })

    expect(result).toMatchObject({ output: plan, cached: false })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    const message = body.messages[1].content as string
    expect(message).not.toContain('DO_NOT_SEND_THIS_EVIDENCE')
    const payload = JSON.parse(message.slice(message.indexOf('<untrusted_data>') + 16, message.lastIndexOf('</untrusted_data>')))
    expect(payload.scores.overall).toBe(70)
    expect(payload.metrics.files).toBe(10)
    expect(payload.metrics.fileComplexities).toBeUndefined()
    expect(payload.topFindings).toHaveLength(1)
    expect(payload.topFindings[0].ruleId).toBe('secret-github-token')

    const stored = vi.mocked(prisma.aiSuggestion).upsert.mock.calls[0][0].create
    expect(stored).toMatchObject({ kind: 'report', findingKey: expect.stringMatching(/^:[0-9a-f]{64}$/) })
  })

  it('rejects malformed plans', async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse({ summary: 'only summary' }))
    await expect(reportPlan('u1', 'proj', { analysisId: 'a1' })).rejects.toMatchObject({
      code: 'BAD_GATEWAY',
    })
  })
})

describe('testAiConnection', () => {
  it('performs a minimal provider call and returns the active provider', async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse({ ok: true }))
    await expect(testAiConnection('u1')).resolves.toEqual({
      ok: true,
      provider: 'openai',
      model: 'gpt-4o-mini',
    })
  })
})

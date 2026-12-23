import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({
  getSharedAnalysis: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

vi.mock('next/navigation', () => ({ notFound: hoisted.notFound }))
vi.mock('@/server/services/share-links', () => ({
  getSharedAnalysis: hoisted.getSharedAnalysis,
}))

import SharedReportPage from './page'

const sharedReport = {
  project: { name: 'Demo Repo', repoFullName: 'owner/repo', defaultBranch: 'main', repoPrivate: false },
  branch: 'main',
  commitSha: 'abcdef1234567890',
  overallScore: 82,
  architectureScore: 90,
  techDebtScore: 70,
  performanceScore: 80,
  documentationScore: 60,
  securityScore: 95,
  designSystemScore: null,
  techStack: { framework: 'Next.js', languages: ['TypeScript'] },
  structure: { fileCount: 2, loc: 30 },
  metrics: { files: 2, loc: 30 },
  findings: [
    {
      id: 'f1',
      category: 'security',
      severity: 'critical',
      title: 'Possible secret',
      detail: 'Token-like value',
      file: 'src/a.ts',
      line: 4,
      recommendation: 'Rotate it',
    },
  ],
  durationMs: 1200,
  createdAt: new Date('2026-12-20T10:00:00Z'),
  completedAt: new Date('2026-12-20T10:00:01Z'),
  sharedAt: new Date('2026-12-20T11:00:00Z'),
}

describe('SharedReportPage', () => {
  beforeEach(() => {
    hoisted.getSharedAnalysis.mockReset()
    hoisted.notFound.mockClear()
  })
  afterEach(() => cleanup())

  it('renders a shared report for a valid token', async () => {
    hoisted.getSharedAnalysis.mockResolvedValueOnce(sharedReport)
    const element = await SharedReportPage({ params: Promise.resolve({ token: 'a'.repeat(32) }) })
    render(element)

    expect(screen.getByText('Demo Repo')).toBeTruthy()
    expect(screen.getByText('Shared read-only report')).toBeTruthy()
    expect(screen.getByText('Possible secret')).toBeTruthy()
    expect(screen.getAllByText('82').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Suppress/)).toBeNull()
    expect(screen.queryByText(/AI suggestion/)).toBeNull()
  })

  it('returns not found for an invalid or revoked token', async () => {
    hoisted.getSharedAnalysis.mockResolvedValueOnce(null)
    await expect(
      SharedReportPage({ params: Promise.resolve({ token: 'bad' }) })
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(hoisted.notFound).toHaveBeenCalled()
  })
})

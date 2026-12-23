import { describe, expect, it } from 'vitest'
import { attentionList } from './attention'

const project = (slug: string, overall: number | null, status?: string) => ({
  slug,
  name: slug,
  latestScores: overall == null ? null : { overall },
  lastAnalyzedAt: overall == null ? null : '2026-12-20T00:00:00Z',
  analyses: status ? [{ status, createdAt: '2026-12-20T00:00:00Z' }] : [],
})

describe('attentionList', () => {
  it('lists each project once with every reason, worst first', () => {
    const list = attentionList(
      [
        project('new', null),
        project('fine', 90, 'completed'),
        project('middling', 70, 'completed'),
        project('leaky', 78, 'failed'),
      ],
      { leaky: 2 }
    )
    expect(list.map(({ slug, level }) => [slug, level])).toEqual([
      ['leaky', 'critical'],
      ['middling', 'warning'],
      ['new', 'unknown'],
    ])
    expect(list[0].reasons).toEqual(['2 critical security findings open', 'The latest scan failed', 'Overall score is 78'])
    expect(list[0].href).toBe('/projects/leaky?tab=findings&category=security')
  })

  it('flags a critical security finding even when the score is high', () => {
    expect(attentionList([project('high', 95, 'completed')], { high: 1 })[0].level).toBe('critical')
  })

  it('leaves out healthy projects', () => {
    expect(attentionList([project('fine', 80, 'completed')], {})).toEqual([])
  })
})

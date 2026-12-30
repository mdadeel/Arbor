import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { scanDependencyVulnerabilities } from './dependency-scan'

function jsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  } as Response
}

const lodashDetail = {
  id: 'GHSA-lodash',
  summary: 'Prototype pollution in lodash',
  aliases: ['CVE-2021-23337'],
  database_specific: { severity: 'HIGH' },
  affected: [
    {
      package: { ecosystem: 'npm', name: 'lodash' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }],
    },
  ],
}

const sharedDetail = {
  id: 'GHSA-shared',
  summary: 'Shared advisory affecting a scoped package',
  database_specific: { severity: 'LOW' },
  affected: [
    {
      package: { ecosystem: 'npm', name: '@scope/pkg' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.2.4' }] }],
    },
  ],
}

const lockfile = JSON.stringify(
  {
    name: 'app',
    lockfileVersion: 3,
    packages: {
      '': { name: 'app', version: '1.0.0' },
      'node_modules/lodash': { version: '4.17.20' },
      'node_modules/@scope/pkg': { version: '1.2.3' },
      'node_modules/react': { version: '18.2.0' },
    },
  },
  null,
  2
)

let repoDir: string
const fetchMock = vi.fn()

beforeEach(() => {
  repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-osv-'))
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fs.rmSync(repoDir, { recursive: true, force: true })
})

function detailFor(url: string) {
  if (url.endsWith('/GHSA-lodash')) return jsonResponse(lodashDetail)
  if (url.endsWith('/GHSA-shared')) return jsonResponse(sharedDetail)
  return jsonResponse({ error: 'not found' }, 404)
}

describe('scanDependencyVulnerabilities', () => {
  it('queries OSV with package names and versions, then fetches advisory details once', async () => {
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), lockfile)
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (url === 'https://api.osv.dev/v1/querybatch') {
        expect(init.method).toBe('POST')
        return Promise.resolve(
          jsonResponse({
            results: [
              { vulns: [{ id: 'GHSA-shared', modified: '2024-01-01T00:00:00Z' }] },
              { vulns: [{ id: 'GHSA-lodash' }, { id: 'GHSA-lodash' }] },
              {},
            ],
          })
        )
      }
      expect(init.method ?? 'GET').toBe('GET')
      return Promise.resolve(detailFor(url))
    })

    const findings = await scanDependencyVulnerabilities(repoDir)

    const batchCall = fetchMock.mock.calls.find(([url]) => url === 'https://api.osv.dev/v1/querybatch')
    expect(batchCall).toBeDefined()
    const batchBody = JSON.parse(batchCall![1].body)
    expect(batchBody).toEqual({
      queries: [
        { version: '1.2.3', package: { name: '@scope/pkg', ecosystem: 'npm' } },
        { version: '4.17.20', package: { name: 'lodash', ecosystem: 'npm' } },
        { version: '18.2.0', package: { name: 'react', ecosystem: 'npm' } },
      ],
    })
    const detailUrls = fetchMock.mock.calls
      .map(([url]) => url as string)
      .filter((url) => url.startsWith('https://api.osv.dev/v1/vulns/'))
    expect(detailUrls.sort()).toEqual([
      'https://api.osv.dev/v1/vulns/GHSA-lodash',
      'https://api.osv.dev/v1/vulns/GHSA-shared',
    ])

    expect(findings.map((finding) => finding.title)).toEqual([
      'lodash@4.17.20 has 1 known vulnerability',
      '@scope/pkg@1.2.3 has 1 known vulnerability',
    ])
    expect(findings[0]).toMatchObject({
      ruleId: 'dependency-advisory',
      category: 'security',
      severity: 'warning',
      file: 'package-lock.json',
      confidence: 'high',
    })
    expect(findings[0].explanation).toContain('OSV.dev')
    expect(findings[0].impact).toBeTruthy()
    expect(findings[0].line).toBeGreaterThan(0)
    expect(findings[0].detail).toContain('4.17.21')
    expect(findings[1]).toMatchObject({
      ruleId: 'dependency-advisory',
      severity: 'info',
      file: 'package-lock.json',
    })
  })

  it('returns nothing and makes no requests when there is no lockfile', async () => {
    await expect(scanDependencyVulnerabilities(repoDir)).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a lockfile symlinked outside the repository and makes no requests', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-osv-outside-'))
    try {
      fs.writeFileSync(path.join(outside, 'package-lock.json'), lockfile)
      fs.symlinkSync(path.join(outside, 'package-lock.json'), path.join(repoDir, 'package-lock.json'))

      const findings = await scanDependencyVulnerabilities(repoDir)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(findings).toHaveLength(1)
      expect(findings[0]).toMatchObject({ id: 'dependency-scan-unavailable', severity: 'warning' })
      expect(findings[0].detail).toContain('outside the repository')
    } finally {
      fs.rmSync(outside, { recursive: true, force: true })
    }
  })

  it('uses npm-shrinkwrap.json when present and reports malformed lockfiles', async () => {
    fs.writeFileSync(path.join(repoDir, 'npm-shrinkwrap.json'), lockfile)
    fetchMock.mockResolvedValueOnce(jsonResponse({ results: [{}, {}, {}] }))
    await expect(scanDependencyVulnerabilities(repoDir)).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fs.rmSync(path.join(repoDir, 'npm-shrinkwrap.json'))
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), '{ not json')
    const findings = await scanDependencyVulnerabilities(repoDir)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'dependency-scan-unavailable',
      ruleId: 'dependency-scan-unavailable',
      category: 'analysis',
      severity: 'warning',
    })
    expect(findings[0].detail).toContain('package-lock.json')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('turns provider HTTP failures and timeouts into a scan warning without throwing', async () => {
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), lockfile)
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'unavailable' }, 503))
    const failed = await scanDependencyVulnerabilities(repoDir)
    expect(failed).toHaveLength(1)
    expect(failed[0].ruleId).toBe('dependency-scan-unavailable')
    expect(failed[0].detail).toContain('HTTP 503')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fetchMock.mockReset()
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
      expect(init.signal).toBeInstanceOf(AbortSignal)
      const error = new Error('aborted')
      error.name = 'AbortError'
      return Promise.reject(error)
    })
    const timedOut = await scanDependencyVulnerabilities(repoDir)
    expect(timedOut).toHaveLength(1)
    expect(timedOut[0].detail).toContain('timed out')
  })

  it('keeps advisory findings when only the detail lookup fails', async () => {
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), lockfile)
    fetchMock.mockImplementation((url: string) => {
      if (url === 'https://api.osv.dev/v1/querybatch') {
        return Promise.resolve(
          jsonResponse({
            results: [
              { vulns: [{ id: 'GHSA-lodash' }] },
              {},
              {},
            ],
          })
        )
      }
      return Promise.resolve(jsonResponse({ error: 'unavailable' }, 503))
    })

    const findings = await scanDependencyVulnerabilities(repoDir)
    expect(findings).toHaveLength(1)
    expect(findings[0].ruleId).toBe('dependency-advisory')
    expect(findings[0].severity).toBe('warning')
    expect(findings[0].detail).toContain('GHSA-lodash')
    expect(findings[0].detail).toContain('could not be loaded')
  })

  it('honors .arbor.json rule disables for dependency findings', async () => {
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), lockfile)
    fs.writeFileSync(
      path.join(repoDir, '.arbor.json'),
      JSON.stringify({ rules: { 'dependency-advisory': 'off' } })
    )
    fetchMock.mockImplementation((url: string) => {
      if (url === 'https://api.osv.dev/v1/querybatch') {
        return Promise.resolve(
          jsonResponse({
            results: [{ vulns: [{ id: 'GHSA-lodash' }] }, {}, {}],
          })
        )
      }
      return Promise.resolve(detailFor(url))
    })

    await expect(scanDependencyVulnerabilities(repoDir)).resolves.toEqual([])
  })
})

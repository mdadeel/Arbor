import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { gitPathEnv } from './git-env'

const bundle = fs.mkdtempSync(path.join(os.tmpdir(), 'arbor-git-env-'))
afterEach(() => fs.rmSync(bundle, { recursive: true, force: true }))

describe('gitPathEnv', () => {
  it('uses the bundled Git first when it was shipped', () => {
    fs.mkdirSync(path.join(bundle, 'bin'), { recursive: true })
    fs.writeFileSync(path.join(bundle, 'bin', 'git'), '')

    const env = gitPathEnv(bundle)

    expect(env.PATH.split(path.delimiter)[0]).toBe(path.join(bundle, 'bin'))
    expect(env.LD_LIBRARY_PATH).toBe(path.join(bundle, 'lib'))
    expect(env.GIT_SSL_CAINFO).toBe(path.join(bundle, 'ca.pem'))
  })

  it("leaves the host's own Git alone otherwise", () => {
    expect(gitPathEnv(bundle)).toEqual({ PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' })
  })
})

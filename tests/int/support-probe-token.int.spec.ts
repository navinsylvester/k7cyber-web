import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* The probe's token cache (src/lib/dataverse/auth.ts, development only). The notification watch asks for the token from several
   steps at once; near expiry each used to refresh it and write the cache through the same temporary file, which left a stray `}`
   after the JSON and refused every probe-backed call (2026-12-07, -08, -10). */

let dir: string
const cacheFile = () => path.join(dir, 'scripts', '.token_cache.json')

const load = async () => {
  vi.resetModules() // the module keeps the token in memory between calls
  return import('@/lib/dataverse/auth')
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'k7-probe-'))
  await mkdir(path.join(dir, 'scripts'))
  // Expired: the next call has to refresh.
  await writeFile(cacheFile(), JSON.stringify({ access_token: 'old-access', refresh_token: 'old-refresh', exp: 1 }))
  vi.spyOn(process, 'cwd').mockReturnValue(dir)
  vi.stubEnv('SUPPORT_DEV_SERVICE', 'probe')
  vi.stubEnv('DATAVERSE_URL', 'https://example-uat.crm8.dynamics.com')
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(dir, { recursive: true, force: true })
})

describe('probe token cache', () => {
  it('refreshes once for callers that arrive together, and leaves one clean cache file', async () => {
    let n = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      n++
      await new Promise((r) => setTimeout(r, 20))
      // Answers of different lengths, as real ones are (the expiry's decimals vary): the shape that left the stray byte.
      return new Response(JSON.stringify({ access_token: `new-access-${'x'.repeat(n)}`, refresh_token: 'new-refresh', expires_in: 3600 }))
    })
    const { probeToken } = await load()

    const tokens = await Promise.all(Array.from({ length: 6 }, () => probeToken()))

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(new Set(tokens.map((t) => t.accessToken)).size).toBe(1)
    const written = JSON.parse(await readFile(cacheFile(), 'utf8'))
    expect(written).toMatchObject({ access_token: tokens[0].accessToken, refresh_token: 'new-refresh' })
    expect((await readdir(path.join(dir, 'scripts'))).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('lets the next call try again after a refresh fails', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'temporarily_unavailable' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'second-try', refresh_token: 'new-refresh', expires_in: 3600 })))
    const { probeToken } = await load()

    await expect(probeToken()).rejects.toThrow(/refresh failed/)
    await expect(probeToken()).resolves.toMatchObject({ accessToken: 'second-try' })
  })

  it('reads a fresh cache without refreshing', async () => {
    await writeFile(cacheFile(), JSON.stringify({ access_token: 'fresh', refresh_token: 'r', exp: Date.now() / 1000 + 3600 }))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { probeToken } = await load()

    await expect(Promise.all([probeToken(), probeToken()])).resolves.toMatchObject([{ accessToken: 'fresh' }, { accessToken: 'fresh' }])
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'

import { codeDoorAllows, codeDoorMatches, codeDoorOpen, codeDoorPatterns } from '@/lib/learning/code-door'

/* The test code door's address rule (docs/learning-portal/01-build-plan.md decision 11). */
const env = (o: Record<string, string>) => ({ NODE_ENV: 'development', ...o }) as unknown as NodeJS.ProcessEnv

describe('the learning test code door', () => {
  it('reads the list, dropping what is not an address', () => {
    expect(codeDoorPatterns(' LP-TEST-*@k7computing.com, someone@k7computing.com ,nonsense, ,a@b')).toEqual(['lp-test-*@k7computing.com', 'someone@k7computing.com'])
    expect(codeDoorPatterns('')).toEqual([])
  })

  it('matches exact addresses and patterns, without case', () => {
    const p = codeDoorPatterns('lp-test-*@k7computing.com,tester.one@k7computing.com')
    expect(codeDoorMatches('LP-TEST-asha-1@K7computing.com', p)).toBe(true)
    expect(codeDoorMatches('tester.one@k7computing.com', p)).toBe(true)
    expect(codeDoorMatches('tester@k7computing.com', p)).toBe(false)
    expect(codeDoorMatches('asha@k7computing.com', p)).toBe(false)
  })

  it('never lets a * cross the @ or a dot stand for any character', () => {
    const p = codeDoorPatterns('lp-test-*@k7computing.com')
    expect(codeDoorMatches('lp-test-x@evil.com@k7computing.com', p)).toBe(false)
    expect(codeDoorMatches('lp-test-x@k7computingxcom', p)).toBe(false)
    expect(codeDoorMatches('lp-test-x@k7computing.com.evil.com', p)).toBe(false)
    expect(codeDoorMatches('xlp-test-x@k7computing.com', p)).toBe(false)
  })

  it('is shut when the list is empty and on a deployment whatever it says', () => {
    expect(codeDoorOpen(env({}))).toBe(false)
    expect(codeDoorOpen(env({ LEARNING_CODE_DOOR: 'lp-test-*@k7computing.com' }))).toBe(true)
    expect(codeDoorOpen(env({ NODE_ENV: 'production', LEARNING_CODE_DOOR: 'lp-test-*@k7computing.com' }))).toBe(false)
    expect(codeDoorOpen(env({ NODE_ENV: 'production', K7_LOCAL_BUILD: '1', LEARNING_CODE_DOOR: 'lp-test-*@k7computing.com' }))).toBe(true)
    expect(codeDoorAllows('lp-test-a@k7computing.com', env({ NODE_ENV: 'production', LEARNING_CODE_DOOR: 'lp-test-*@k7computing.com' }))).toBe(false)
    expect(codeDoorAllows('lp-test-a@k7computing.com', env({ LEARNING_CODE_DOOR: 'lp-test-*@k7computing.com' }))).toBe(true)
  })
})

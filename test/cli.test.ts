import { describe, expect, test } from 'bun:test'

import { flagOutput } from '../src/core/cli'

describe('flags', () => {
  test('--version prints a bare version, which the installers compare against', () => {
    expect(flagOutput('--version')).toMatch(/^\d+\.\d+\.\d+.*\n$/u)
    expect(flagOutput('-v')).toBe(flagOutput('--version')!)
  })

  test('--help prints usage', () => {
    expect(flagOutput('--help')).toContain('Usage: luoicode [path]')
    expect(flagOutput('-h')).toBe(flagOutput('--help')!)
  })

  test('a path is not a flag', () => {
    expect(flagOutput('src')).toBeNull()
    expect(flagOutput()).toBeNull()
  })
})

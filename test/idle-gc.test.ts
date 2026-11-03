import { afterEach, expect, spyOn, test, jest } from 'bun:test'

import { collectGarbageWhenIdle } from '../src/core/idleGc'

afterEach(() => {
  jest.useRealTimers()
})

test('collects once after two quiet checks, and again only after new work', () => {
  jest.useFakeTimers()
  const gc = spyOn(Bun, 'gc').mockImplementation(() => 0)
  let frames = 0
  const stop = collectGarbageWhenIdle(() => frames)

  frames += 3
  jest.advanceTimersByTime(5000)
  jest.advanceTimersByTime(5000)
  expect(gc).not.toHaveBeenCalled()
  jest.advanceTimersByTime(5000)
  expect(gc).toHaveBeenCalledTimes(1)
  jest.advanceTimersByTime(20_000)
  expect(gc).toHaveBeenCalledTimes(1)

  frames += 1
  jest.advanceTimersByTime(15_000)
  expect(gc).toHaveBeenCalledTimes(2)
  stop()
  gc.mockRestore()
})

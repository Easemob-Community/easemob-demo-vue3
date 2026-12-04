import { afterEach, describe, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/runtime'

import happyDOMEnvironment from '../happy-dom-environment'

const happyDOM = builtinEnvironments['happy-dom']

afterEach(() => {
  vi.restoreAllMocks()
})

describe('happy-dom 测试环境', () => {
  it.each(['localStorage', 'sessionStorage'] as const)('%s 使用 happy-dom Storage', (key) => {
    expect(globalThis[key]).toBeInstanceOf(Storage)
    expect(globalThis[key]).toBe(window[key])
  })

  it('初始化失败时恢复原有全局描述符', async () => {
    const fakeGlobal: Record<string, unknown> = {}
    const nodeStorage = { source: 'node' }
    const descriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: false,
      get: () => nodeStorage,
    }
    Object.defineProperty(fakeGlobal, 'localStorage', descriptor)
    vi.spyOn(happyDOM, 'setup').mockRejectedValueOnce(new Error('setup failed'))

    await expect(happyDOMEnvironment.setup(fakeGlobal, {})).rejects.toThrow('setup failed')

    expect(Object.getOwnPropertyDescriptor(fakeGlobal, 'localStorage')).toEqual(descriptor)
    expect('sessionStorage' in fakeGlobal).toBe(false)
  })

  it('teardown 失败时仍恢复原有描述符并清理新增全局', async () => {
    const fakeGlobal: Record<string, unknown> = {}
    const nodeStorage = { source: 'node' }
    const descriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: false,
      get: () => nodeStorage,
    }
    Object.defineProperty(fakeGlobal, 'localStorage', descriptor)
    vi.spyOn(happyDOM, 'setup').mockImplementationOnce(async (global) => {
      global.localStorage = 'happy-dom-local'
      global.sessionStorage = 'happy-dom-session'
      return {
        teardown: () => Promise.reject(new Error('teardown failed')),
      }
    })

    const environment = await happyDOMEnvironment.setup(fakeGlobal, {})
    await expect(environment.teardown(fakeGlobal)).rejects.toThrow('teardown failed')

    expect(Object.getOwnPropertyDescriptor(fakeGlobal, 'localStorage')).toEqual(descriptor)
    expect('sessionStorage' in fakeGlobal).toBe(false)
  })
})

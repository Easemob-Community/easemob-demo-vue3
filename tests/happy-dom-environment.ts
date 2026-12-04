import { builtinEnvironments } from 'vitest/runtime'
import type { Environment } from 'vitest/runtime'

const happyDOM = builtinEnvironments['happy-dom']
const storageKeys = ['localStorage', 'sessionStorage'] as const

export default {
  ...happyDOM,
  async setup(global, options) {
    const originals = storageKeys.map(
      (key) => [key, Object.getOwnPropertyDescriptor(global, key)] as const,
    )
    const restore = (target: typeof global) => {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(target, key, descriptor)
        else delete target[key]
      }
    }

    try {
      // Node 25+ 的同名全局会让 Vitest 跳过 happy-dom 存储注入，先移除再交给原环境处理。
      for (const [key] of originals) delete global[key]

      const environment = await happyDOM.setup(global, options)

      return {
        async teardown(target) {
          try {
            await environment.teardown(target)
          } finally {
            restore(target)
          }
        },
      }
    } catch (error) {
      restore(global)
      throw error
    }
  },
} satisfies Environment

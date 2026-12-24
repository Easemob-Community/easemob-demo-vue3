import { shallowRef } from 'vue'
import type { SDK5ChatClient } from '@easemob-community/callkit-vue3-v5'

// 由 WebSDK 在登录和登出时通知，避免重复创建连接或读取 UIKit 的私有字段。
export const callClient = shallowRef<SDK5ChatClient | null>(null)

export class CallClientManager {
  static readonly key = 'demoCallClientManager'
  private client!: SDK5ChatClient

  bind(client: SDK5ChatClient) {
    // CallKit 的窗口通过 user 判断通话对端，SDK 5 则提供 getCurrentUserId。
    // 只在传给 CallKit 的视图中补充兼容字段，SDK 方法仍由原实例执行。
    // WebSDK 5.2.1 将 expires_in 的秒数直接赋给 expireAt，CallKit 需要毫秒时间戳。
    // 仅转换一天内的正有效期，保留绝对时间戳和无效值，由 CallKit 校验过期。
    const getRTCTokenInfo: SDK5ChatClient['getRTCTokenInfo'] = async (params) => {
      const requestedAt = Date.now()
      const info = await client.getRTCTokenInfo(params)
      const seconds = info.expireAt
      return seconds > 0 && seconds <= 86400
        ? { ...info, expireAt: requestedAt + seconds * 1000 }
        : info
    }
    this.client = new Proxy(client, {
      get(target, key) {
        if (key === 'user') return target.getCurrentUserId()
        if (key === 'getRTCTokenInfo') return getRTCTokenInfo
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  }

  onSessionReady() {
    callClient.value = this.client
  }

  onSessionEnding() {
    if (callClient.value === this.client) callClient.value = null
  }
}

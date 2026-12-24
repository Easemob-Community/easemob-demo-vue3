import { CALL_TYPE, createCallKitV5 } from '@easemob-community/callkit-vue3-v5'
import { expect, it, vi } from 'vitest'
import { UIKitClient, WEBSDK5_MANAGERS } from '@easemob-community/uikit-sdk-websdk5'
import { CallClientManager, callClient } from '@/utils/callClient'

vi.mock('agora-rtc-sdk-ng', () => ({ default: {} }))

it('通过真实 WebSDK 管理器注册复用 UIKit 实例，仅在登录期间提供通话能力', async () => {
  const bind = vi.spyOn(CallClientManager.prototype, 'bind')
  const wrapper = new UIKitClient({
    appKey: 'demo#test',
    managers: [...(WEBSDK5_MANAGERS ?? []), CallClientManager],
  })
  expect(bind).toHaveBeenCalledOnce()
  const manager = bind.mock.instances[0]
  if (!(manager instanceof CallClientManager)) throw new Error('通话管理器未注册')
  const client = bind.mock.calls[0]![0]
  expect(callClient.value).toBeNull()
  const user = vi.spyOn(client, 'getCurrentUserId').mockReturnValue('alice')
  manager.onSessionReady()
  expect(callClient.value?.chatManager).toBe(wrapper.chatManager)
  expect(Reflect.get(callClient.value!, 'user')).toBe('alice')
  expect(callClient.value?.getCurrentUserId()).toBe('alice')
  expect(user.mock.contexts.at(-1)).toBe(client)
  // 在 IM 发送边界拦截，验证真实 CallKit 和 WebSDK 生成的定向群邀请，不访问网络。
  vi.spyOn(client, 'getClientResource').mockReturnValue('web')
  const credentials = {
    rtcToken: 'test',
    appId: 'test',
    rtcUid: 1,
    channelName: 'test',
    expireAt: 86400,
  }
  const token = vi.spyOn(client, 'getRTCTokenInfo').mockResolvedValue(credentials)
  const send = vi.spyOn(wrapper.chatManager, 'sendMessage').mockRejectedValue(new Error('测试拦截'))
  const kit = createCallKitV5({ client: callClient.value! })
  try {
    const before = Date.now()
    const info = await callClient.value!.getRTCTokenInfo({ channelName: 'test' })
    expect(info.expireAt).toBeGreaterThanOrEqual(before + 86400000)
    expect(info.expireAt).toBeLessThanOrEqual(Date.now() + 86400000)
    expect(credentials.expireAt).toBe(86400)
    for (const expireAt of [0, Date.now() - 1000, Date.now() + 30000]) {
      token.mockResolvedValueOnce({ ...credentials, expireAt })
      expect((await callClient.value!.getRTCTokenInfo()).expireAt).toBe(expireAt)
    }
    token.mockResolvedValueOnce({ ...credentials, expireAt: Date.now() - 1000 })
    const invite = () => kit.core.inviteCall({ calleeUserId: 'bob', callType: CALL_TYPE.AUDIO_1V1 })
    await expect(invite()).rejects.toThrow('RTC Token 已过期')
    expect(send).not.toHaveBeenCalled()
    await expect(invite()).rejects.toThrow('测试拦截')
    send.mockClear()
    await expect(
      kit.core.inviteGroupCall({
        groupId: '123456',
        participantIds: ['bob', 'carol'],
        callType: CALL_TYPE.VIDEO_MULTI,
      }),
    ).rejects.toThrow('测试拦截')
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      conversationId: '123456',
      conversationType: 'groupChat',
      receiverList: ['bob', 'carol'],
      ext: { action: 'invite', type: CALL_TYPE.VIDEO_MULTI, invitedMembers: ['bob', 'carol'] },
    })
  } finally {
    await kit.dispose()
    manager.onSessionEnding()
    vi.restoreAllMocks()
  }
  expect(callClient.value).toBeNull()
})

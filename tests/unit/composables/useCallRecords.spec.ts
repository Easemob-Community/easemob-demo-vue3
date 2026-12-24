import { effectScope, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import type { CallKitEvent } from '@easemob-community/callkit-vue3-v5'
import type { UiMessage } from '@easemob-community/uikit-im'
import { useCallRecords } from '@/composables/useCallRecords'
import i18n from '@/locales'

const addMessage = vi.fn()
const updateConversation = vi.fn()
const stopRtc = vi.fn()
const stopCore = vi.fn()
const messages: UiMessage[] = []
let event: (e: CallKitEvent) => void
let remote: (e: { type: string }) => void

vi.mock('@/config/dev', () => ({ getSDKInitConfig: () => ({ appKey: 'org#demo' }) }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ loginMode: 'phone' }) }))
vi.mock('@easemob-community/uikit-im', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@easemob-community/uikit-im')>()),
  useClient: () => ({ currentUser: ref('alice') }),
  useUIKit: () => ({
    stores: {
      message: { getMessages: () => messages, addMessage },
      conversation: { updateConversation },
    },
  }),
}))
vi.mock('@easemob-community/callkit-vue3-v5', () => ({
  useCallKitCore: () => ({
    isInitialized: ref(true),
    callState: { callId: 'group' },
    onCallEvent: (cb: typeof event) => {
      event = cb
      return stopCore
    },
    getRtcService: () => ({
      subscribeRemoteEvents: (cb: typeof remote) => {
        remote = cb
        return stopRtc
      },
    }),
  }),
}))

it('对齐首次远端入会时间并更新原群摘要，邀请失败不补录，卸载清理订阅', () => {
  i18n.global.locale.value = 'zh-CN'
  const scope = effectScope()
  const time = vi.spyOn(Date, 'now').mockReturnValue(10000)
  try {
    scope.run(useCallRecords)
    event({
      type: 'groupCallInit',
      payload: {
        callId: 'group',
        groupId: 'team',
        groupName: 'Demo',
        channel: 'ch',
        callType: 'video',
        callerUserId: 'alice',
        invitedMembers: ['bob'],
      },
    })
    remote({ type: 'userJoined' })
    time.mockReturnValue(15000)
    remote({ type: 'userPublished' })
    time.mockReturnValue(25000)
    const payload = {
      callId: 'group',
      callType: 2,
      callerUserId: 'alice',
      channel: 'ch',
      duration: 24000,
      reason: 'hangup',
    } as const
    event({ type: 'callEnded', payload })
    expect(addMessage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        conversationId: 'team',
        isSelf: true,
        ext: expect.objectContaining({ duration: 15 }),
      }),
    )
    expect(updateConversation).toHaveBeenCalledWith(
      'team',
      expect.objectContaining({ lastMessageText: '[视频通话]' }),
    )
    event({
      type: 'callError',
      payload: { callId: 'bad', type: 'inviteSendFailed', error: 'offline' },
    })
    event({
      type: 'callEnded',
      payload: { ...payload, callId: 'bad', callType: 0, calleeUserId: 'bob' },
    })
    expect(addMessage).toHaveBeenCalledTimes(1)
    messages.push({
      ...addMessage.mock.calls[0]![0],
      type: 'text',
      ext: { action: 'invite', msgType: 'rtcCallWithAgora', type: 0, callId: 'single' },
    })
    event({
      type: 'callEnded',
      payload: { ...payload, callId: 'single', callType: 0, calleeUserId: 'bob' },
    })
    expect(addMessage).toHaveBeenCalledTimes(1)
    expect(updateConversation).toHaveBeenLastCalledWith(
      'bob',
      expect.objectContaining({ lastMessageText: '[音频通话]' }),
    )
  } finally {
    scope.stop()
    time.mockRestore()
  }
  expect(stopRtc).toHaveBeenCalledOnce()
  expect(stopCore).toHaveBeenCalledOnce()
})

import { createApp, h, nextTick, ref, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { provideCalls } from '@/composables/useCalls'

const chat = ref({ id: 'team', name: '研发群', type: 'groupChat' })
const connected = ref(true)
const call = vi.fn()
const groupCall = vi.fn()
const fetchGroupMembers = vi.fn()
const error = vi.fn()
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@easemob-community/uikit-im', () => ({
  useClient: () => ({ currentUser: ref('me'), connected }),
  useMessageActions: () => ({ isMultiSelectMode: ref(false) }),
  useConversation: () => ({ currentConversation: chat }),
  useGroup: () => ({ fetchGroupMembers, getGroupMembers: () => [{ userId: 'owner' }] }),
  useUIKit: () => ({ stores: { userInfo: { getUserInfo: () => undefined } } }),
  useToast: () => ({ error }),
}))
vi.mock('@easemob-community/callkit-vue3-v5', () => ({
  CALL_STATUS: { IDLE: 'idle' },
  useCallKit: () => ({ call, groupCall }),
  useCallKitCore: () => ({ isInitialized: ref(true), callState: { status: 'idle' } }),
  useGroupCallStore: () => ({ isActive: false }),
}))

describe('聊天通话入口', () => {
  let app: App
  let calls: ReturnType<typeof provideCalls>
  beforeEach(() => {
    vi.resetAllMocks()
    chat.value = { id: 'team', name: '研发群', type: 'groupChat' }
    connected.value = true
    app = createApp({
      setup() {
        calls = provideCalls()
        return () => h('div')
      },
    })
    app.mount(document.createElement('div'))
  })
  afterEach(() => app.unmount())

  it.each(['audio', 'video'] as const)('单聊 %s 直接拨号，阻止重复点击', async (media) => {
    chat.value = { id: 'alice', name: 'Alice', type: 'singleChat' }
    await Promise.all([calls.start(media), calls.start(media)])
    expect(call).toHaveBeenCalledExactlyOnceWith({ targetUser: 'alice', type: media })
    expect(fetchGroupMembers).not.toHaveBeenCalled()
  })

  it.each(['audio', 'video'] as const)(
    '群聊 %s 先选人，合并分页和群主并只邀请选中的其他成员',
    async (media) => {
      fetchGroupMembers
        .mockResolvedValueOnce({
          list: [{ userId: 'me' }, { userId: 'a' }],
          cursor: 'next',
          hasMore: true,
        })
        .mockResolvedValueOnce({ list: [{ userId: 'a' }, { userId: 'b' }], hasMore: false })
      await calls.start(media)
      await vi.waitFor(() => expect(calls.loading.value).toBe(false))
      expect(calls.picker.value).toEqual({ id: 'team', media })
      expect(fetchGroupMembers).toHaveBeenLastCalledWith('team', 'next', 100)
      expect(calls.members.value.map((m) => m.userId)).toEqual(['a', 'b', 'owner'])
      await calls.start(media, [])
      expect(groupCall).not.toHaveBeenCalled()
      await calls.start(media, ['me', 'b', 'b', 'owner', 'other'])
      expect(groupCall).toHaveBeenCalledExactlyOnceWith({
        groupId: 'team',
        groupName: '研发群',
        participantIds: ['b', 'owner'],
        callType: media,
      })
      expect(calls.picker.value).toBeNull()
    },
  )

  it('切换会话后丢弃旧群成员和确认操作', async () => {
    let finish!: (value: unknown) => void
    fetchGroupMembers.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    await calls.start('video')
    chat.value.id = 'team2'
    await nextTick()
    finish({ list: [{ userId: 'alice' }] })
    await nextTick()
    expect(calls.members.value).toEqual([])
    expect(calls.picker.value).toBeNull()
    await calls.start('video', ['alice'])
    expect(groupCall).not.toHaveBeenCalled()
  })

  it('加载失败可重试，取消后不会发起通话', async () => {
    fetchGroupMembers.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ list: [] })
    await calls.start('audio')
    await nextTick()
    expect(calls.failed.value).toBe(true)
    calls.retry.value++
    await nextTick()
    await nextTick()
    expect(calls.failed.value).toBe(false)
    calls.close()
    await calls.start('audio', ['owner'])
    expect(groupCall).not.toHaveBeenCalled()
  })

  it.each([
    [new Error('RTC Token 已过期'), 'calls.tokenExpired'],
    [{ code: 403 }, 'calls.failedWithCode'],
    [{ code: '包含敏感内容的错误详情' }, 'calls.failed'],
  ])('按拨号错误选择提示，不直接展示异常详情 %j', async (reason, key) => {
    chat.value.type = 'singleChat'
    call.mockRejectedValueOnce(reason)
    await calls.start('audio')
    expect(error).toHaveBeenCalledWith(key)
  })

  it('断线时禁止拨号，拨号失败后恢复并提示', async () => {
    chat.value.type = 'singleChat'
    connected.value = false
    await calls.start('audio')
    expect(call).not.toHaveBeenCalled()
    connected.value = true
    call.mockRejectedValueOnce(new Error())
    await calls.start('audio')
    expect(error).toHaveBeenCalledWith('calls.failed')
    expect(calls.disabled.value).toBe(false)
  })
})

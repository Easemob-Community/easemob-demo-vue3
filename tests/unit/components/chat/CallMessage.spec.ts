import { createApp, h, nextTick, ref, type App } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MESSAGE_STATUS, type UiMessage } from '@easemob-community/uikit-im'
import CallMessage from '@/components/chat/CallMessage.vue'
import { provideCalls } from '@/composables/useCalls'
import i18n from '@/locales'

const call = vi.fn()
const chat = ref({ id: 'alice', type: 'singleChat' })
const selecting = ref(false)
const status = ref(0)
vi.mock('@easemob-community/uikit-im', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@easemob-community/uikit-im')>()),
  EmIcon: () => h('i'),
  useClient: () => ({ currentUser: ref('me'), connected: ref(true) }),
  useConversation: () => ({ currentConversation: chat }),
  useMessageActions: () => ({ isMultiSelectMode: selecting }),
  useGroup: () => ({}),
  useToast: () => ({}),
  useUIKit: () => ({ stores: { message: { getMessages: () => [] } } }),
}))
vi.mock('@easemob-community/callkit-vue3-v5', () => ({
  CALL_STATUS: { IDLE: 0 },
  useCallKit: () => ({ call }),
  useCallKitCore: () => ({
    isInitialized: ref(true),
    callState: {
      get status() {
        return status.value
      },
    },
  }),
  useGroupCallStore: () => ({ isActive: false }),
}))

let app: App
function mount(media: string, group = false) {
  const message: UiMessage = {
    msgLocalId: 'local',
    msgServerId: 'server',
    timestamp: 123,
    conversationId: 'alice',
    conversationType: group ? 'groupChat' : 'singleChat',
    from: 'alice',
    to: 'me',
    sender: { userId: 'alice' },
    isSelf: false,
    status: MESSAGE_STATUS.SENT,
    sendStatus: MESSAGE_STATUS.SENT,
    type: 'custom',
    body: {
      event: 'rtcCallRecord',
      params: { media, duration: '0', reason: 'noResponse', callId: 'missed' },
    },
    ext: {},
  }
  const root = document.createElement('div')
  app = createApp({
    setup() {
      provideCalls()
      return () => h(CallMessage, { message })
    },
  })
  app.use(i18n).mount(root)
  return root
}

beforeEach(() => {
  call.mockClear()
  selecting.value = false
  status.value = 0
  chat.value = { id: 'alice', type: 'singleChat' }
})
afterEach(() => app.unmount())

it.each(['audio', 'video'])('点击单聊 %s 记录按原类型回拨，连点只拨一次', (media) => {
  const button = mount(media).querySelector('button')!
  button.click()
  button.click()
  expect(call).toHaveBeenCalledExactlyOnceWith({ targetUser: 'alice', type: media })
})

it('群聊记录不可回拨', () => {
  chat.value.type = 'groupChat'
  const root = mount('video', true)
  root.querySelector<HTMLElement>('.call-message')!.click()
  expect(root.querySelector('button')).toBeNull()
  expect(call).not.toHaveBeenCalled()
})

it('多选、通话中和切换会话时不会误拨', async () => {
  const root = mount('audio')
  selecting.value = true
  await nextTick()
  expect(root.querySelector('button')).toBeNull()
  selecting.value = false
  status.value = 7
  await nextTick()
  expect(root.querySelector('button')).toBeNull()
  status.value = 0
  await nextTick()
  const button = root.querySelector('button')!
  chat.value.id = 'bob'
  button.click()
  expect(call).not.toHaveBeenCalled()
})

it('长按菜单松手后的点击不回拨', () => {
  const button = mount('video').querySelector('button')!
  const touch = new Event('touchstart')
  Object.defineProperty(touch, 'timeStamp', { value: 1 })
  button.dispatchEvent(touch)
  const click = new MouseEvent('click')
  Object.defineProperty(click, 'timeStamp', { value: 650 })
  button.dispatchEvent(click)
  expect(call).not.toHaveBeenCalled()
})

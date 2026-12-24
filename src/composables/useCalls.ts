import { computed, ref, shallowRef, watch } from 'vue'
import { createInjectionState } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  useClient,
  useConversation,
  useGroup,
  useMessageActions,
  type UiMessage,
  useToast,
  useUIKit,
} from '@easemob-community/uikit-im'
import {
  CALL_STATUS,
  useCallKit,
  useCallKitCore,
  useGroupCallStore,
  type GroupMember,
} from '@easemob-community/callkit-vue3-v5'

type Media = 'audio' | 'video'

export const [provideCalls, useCalls] = createInjectionState(() => {
  const { currentUser, connected } = useClient()
  const { currentConversation } = useConversation()
  const { isMultiSelectMode } = useMessageActions()
  const { fetchGroupMembers, getGroupMembers } = useGroup()
  const { stores } = useUIKit()
  const { t } = useI18n()
  const toast = useToast()
  const kit = useCallKit()
  const { isInitialized, callState } = useCallKitCore()
  const group = useGroupCallStore()
  const dialing = ref(false)
  const busy = computed(() => group.isActive || callState.status !== CALL_STATUS.IDLE)
  const disabled = computed(
    () => !connected.value || !isInitialized.value || busy.value || dialing.value,
  )
  const picker = shallowRef<{ id: string; media: Media } | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const retry = ref(0)
  const members = shallowRef<GroupMember[]>([])

  function canRedial(message: UiMessage) {
    const chat = currentConversation.value
    return (
      message.conversationType === 'singleChat' &&
      chat?.type === 'singleChat' &&
      chat.id === message.conversationId &&
      chat.id !== currentUser.value &&
      !isMultiSelectMode.value &&
      !disabled.value
    )
  }

  function close() {
    picker.value = null
  }

  watch(
    [() => currentConversation.value?.id, () => currentConversation.value?.type, currentUser, busy],
    close,
  )

  // 通话中也为追加邀请提供成员。切换群或取消时停止后续分页，丢弃过期结果。
  const groupId = computed(() => group.session?.groupId || picker.value?.id)
  watch([groupId, retry, currentUser], async ([id], _, onCleanup) => {
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    members.value = []
    loading.value = !!id
    failed.value = false
    if (!id) return
    try {
      let cursor: string | undefined
      const seen = new Set<string>()
      const users = new Map<string, GroupMember>()
      do {
        const page = await fetchGroupMembers(id, cursor, 100)
        if (cancelled) return
        for (const member of page.list) users.set(member.userId, member)
        if (!page.hasMore) break
        if (!page.cursor || seen.has(page.cursor)) throw new Error('群成员分页游标异常')
        cursor = page.cursor
        seen.add(cursor)
      } while (cursor)
      // UIKit 会额外补齐群主、管理员。
      for (const member of getGroupMembers(id)) users.set(member.userId, member)
      users.delete(currentUser.value)
      users.delete('')
      members.value = Array.from(users.values(), ({ userId, nickname, avatarUrl }) => {
        const profile = stores.userInfo.getUserInfo(userId)
        return {
          userId,
          nickname: nickname || profile?.nickname,
          avatarUrl: avatarUrl || profile?.avatarUrl,
        }
      })
    } catch {
      if (!cancelled) failed.value = true
    } finally {
      if (!cancelled) loading.value = false
    }
  })

  async function start(media: Media, selection?: string[]) {
    const chat = currentConversation.value
    if (!chat || disabled.value) return
    const isGroup = chat.type === 'groupChat'
    if (isGroup && !selection) {
      picker.value = { id: chat.id, media }
      return
    }
    if (selection && (!isGroup || picker.value?.id !== chat.id || picker.value.media !== media))
      return
    const selected = new Set(selection)
    const participantIds = members.value.map((m) => m.userId).filter((id) => selected.has(id))
    if (isGroup && !participantIds.length) return
    dialing.value = true
    try {
      if (isGroup) {
        await kit.groupCall({
          groupId: chat.id,
          groupName: chat.name,
          participantIds,
          callType: media,
        })
        close()
      } else if (chat.type === 'singleChat' && chat.id !== currentUser.value) {
        await kit.call({ targetUser: chat.id, type: media })
      }
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined
      if (err instanceof Error && err.message === 'RTC Token 已过期') {
        toast.error(t('calls.tokenExpired'))
      } else if (
        typeof code === 'number' ||
        (typeof code === 'string' && /^[-A-Z0-9_]{1,40}$/.test(code))
      ) {
        toast.error(t('calls.failedWithCode', { code }))
      } else {
        toast.error(t('calls.failed'))
      }
    } finally {
      dialing.value = false
    }
  }

  return { start, canRedial, disabled, picker, members, loading, failed, retry, close, dialing }
})

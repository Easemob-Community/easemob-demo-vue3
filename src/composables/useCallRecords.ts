import { onScopeDispose, watch } from 'vue'
import { useClient, useUIKit } from '@easemob-community/uikit-im'
import { useCallKitCore } from '@easemob-community/callkit-vue3-v5'
import { getSDKInitConfig } from '@/config/dev'
import { useUserStore } from '@/store/modules/user'
import { finishCall, readCallRecord, resolveDemoPreview, setCallScope } from '@/utils/callRecord'

export function useCallRecords() {
  const { currentUser } = useClient()
  const { stores } = useUIKit()
  const core = useCallKitCore()
  const user = useUserStore()
  const groups = new Map<string, string>()
  const joined = new Map<string, number>()
  const failed = new Set<string>()

  watch(
    currentUser,
    (id) => {
      const config = getSDKInitConfig(user.loginMode === 'dev' ? 'dev' : 'phone')
      setCallScope(config.appId || config.appKey || '', id)
      groups.clear()
      joined.clear()
      failed.clear()
    },
    { immediate: true },
  )

  watch(
    core.isInitialized,
    (ready, _, cleanup) => {
      if (!ready) return
      const stop = core.getRtcService()?.subscribeRemoteEvents((event) => {
        if (event.type !== 'userJoined' && event.type !== 'userPublished') return
        const id = core.callState.callId
        if (id && !joined.has(id)) joined.set(id, Date.now())
      })
      if (stop) cleanup(stop)
    },
    { immediate: true },
  )

  onScopeDispose(
    core.onCallEvent((event) => {
      if (event.type === 'groupCallInit' || event.type === 'incomingCall') {
        if (event.payload.groupId) groups.set(event.payload.callId, event.payload.groupId)
      }
      if (
        event.type === 'callError' &&
        ['inviteSendFailed', 'groupInviteSendFailed'].includes(event.payload.type)
      ) {
        if (event.payload.callId) failed.add(event.payload.callId)
      }
      if (event.type !== 'callEnded') return
      const { callId } = event.payload
      const groupId = groups.get(callId)
      const joinedAt = joined.get(callId)
      groups.delete(callId)
      joined.delete(callId)
      if (failed.delete(callId)) return
      const msg = finishCall(event.payload, currentUser.value, groupId || '', joinedAt || 0)
      if (!msg) return
      // 当 SDK 未将本端发出的邀请回填到 UIKit 时，仅补本地记录，不向群内其他人广播。
      const id = msg.conversationId
      const existing = stores.message
        .getMessages(id)
        .some((m) => m.from === msg.from && readCallRecord(m)?.callId === callId)
      if (!existing) stores.message.addMessage(msg)
      stores.conversation.updateConversation(id, {
        lastMessageText: resolveDemoPreview(msg),
        lastMessageTime: msg.timestamp,
        lastMessageFrom: msg.from,
        lastMessageSenderName: msg.sender?.nickname,
      })
    }),
  )
}

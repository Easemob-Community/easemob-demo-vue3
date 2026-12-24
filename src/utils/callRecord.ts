import { ref } from 'vue'
import { useSessionStorage } from '@vueuse/core'
import { MESSAGE_STATUS, type UiMessage } from '@easemob-community/uikit-im'
import type { CallKitEvent } from '@easemob-community/callkit-vue3-v5'
import { resolveStickerLastMessageText } from '@/config/sticker'
import i18n from '@/locales'

type Ended = Extract<CallKitEvent, { type: 'callEnded' }>['payload']
interface RecordInfo {
  callId: string
  media: 'audio' | 'video'
  duration: number
  reason: string
}

// 只保存本标签页最近的通话结果，不保存信令、凭据或媒体内容。
const results = useSessionStorage<Record<string, RecordInfo>>('demo_call_results', {})
const scope = ref('')
export function setCallScope(app: string, user: string) {
  scope.value = JSON.stringify([app, user])
}
function key(message: UiMessage, id: string) {
  return JSON.stringify([
    scope.value,
    message.conversationType,
    message.conversationId,
    message.from,
    id,
  ])
}

export function isCallInvite(message: UiMessage) {
  return (
    message.type === 'text' &&
    message.ext?.msgType === 'rtcCallWithAgora' &&
    message.ext.action === 'invite'
  )
}

export function readCallRecord(message: UiMessage): RecordInfo | undefined {
  if (message.recalled) return
  const ext = message.ext ?? {}
  if (isCallInvite(message)) {
    const callId = String(ext.callId ?? '')
    const type = Number(ext.type ?? ext.chatType)
    return (
      results.value[key(message, callId)] ?? {
        callId,
        media: type === 1 || type === 2 ? 'video' : 'audio',
        duration: 0,
        reason: '',
      }
    )
  }
  if (
    message.type !== 'custom' ||
    !('event' in message.body) ||
    message.body.event !== 'rtcCallRecord'
  )
    return
  const params = message.body.params ?? {}
  const seconds = Number(params.duration ?? ext.duration)
  return {
    callId: String(params.callId || ext.callId || ''),
    media: (params.media || ext.media) === 'video' ? 'video' : 'audio',
    duration: Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0,
    reason: String(params.reason || ext.reason || 'hangup'),
  }
}

export function formatDuration(seconds: number) {
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
  return parts.map((n) => String(n).padStart(2, '0')).join(':')
}

export function callLabel(record: RecordInfo, self: boolean) {
  const { duration, reason, media } = record
  const t = i18n.global.t
  if (duration > 0) return t('calls.duration', { time: formatDuration(duration) })
  if (!reason) return t('calls.' + media)
  if (reason === 'cancel' || reason === 'remoteCancel')
    return t(self ? 'calls.canceled' : 'calls.peerCanceled')
  if (reason === 'refuse' || reason === 'remoteRefuse')
    return t(self ? 'calls.peerRefused' : 'calls.refused')
  if (reason === 'busy') return t(self ? 'calls.peerBusy' : 'calls.missed')
  if (reason === 'noResponse' || reason === 'remoteNoResponse')
    return t(self ? 'calls.noAnswer' : 'calls.missed')
  return t('calls.ended')
}

export function resolveDemoPreview(message: UiMessage) {
  const record = readCallRecord(message)
  if (!record) return resolveStickerLastMessageText(message)
  return `[${i18n.global.t('chat.messagePreview.' + record.media + 'Call')}]`
}

export function finishCall(
  event: Ended,
  user: string,
  groupId: string,
  joinedAt: number,
  now = Date.now(),
): UiMessage | undefined {
  const { callId, callerUserId: from, calleeUserId, callType, reason } = event
  if (!user || !from || !callId || reason === 'handleOnOtherDevice') return
  const isSelf = from === user
  const group = callType === 2 || callType === 3
  const conversationId = group
    ? groupId || event.groupId || calleeUserId
    : isSelf
      ? calleeUserId
      : from
  if (!conversationId || conversationId === user) return
  // 群主叫在发出邀请后立即进入 IN_CALL，必须等远端加入才开始计时。
  const ms = joinedAt ? now - joinedAt : group && isSelf ? 0 : (event.duration ?? 0)
  const duration = joinedAt || ms > 0 ? Math.max(1, Math.floor(ms / 1000)) : 0
  const record: RecordInfo = {
    callId,
    duration,
    media: callType === 1 || callType === 2 ? 'video' : 'audio',
    reason: !duration && reason === 'hangup' ? 'cancel' : reason,
  }
  const message: UiMessage = {
    type: 'custom',
    msgLocalId: 'local_call_' + callId,
    msgServerId: '',
    from,
    to: group || isSelf ? conversationId : user,
    sender: { userId: from },
    conversationId,
    conversationType: group ? 'groupChat' : 'singleChat',
    sendStatus: MESSAGE_STATUS.SENT,
    status: MESSAGE_STATUS.SENT,
    isSelf,
    timestamp: now,
    ext: { ...record },
    body: { event: 'rtcCallRecord', params: { ...record, duration: String(duration) } },
  }
  const id = key(message, callId)
  if (results.value[id]) return
  results.value = { ...Object.fromEntries(Object.entries(results.value).slice(-99)), [id]: record }
  return message
}

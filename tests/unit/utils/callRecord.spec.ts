import { beforeEach, describe, expect, it } from 'vitest'
import { MESSAGE_STATUS, type UiMessage } from '@easemob-community/uikit-im'
import i18n from '@/locales'
import {
  callLabel,
  finishCall,
  formatDuration,
  readCallRecord,
  resolveDemoPreview,
  setCallScope,
} from '@/utils/callRecord'

const base = {
  msgLocalId: 'msg',
  msgServerId: 'server',
  from: 'alice',
  to: 'bob',
  sender: { userId: 'alice' },
  conversationId: 'bob',
  conversationType: 'singleChat',
  isSelf: true,
  timestamp: 123,
  status: MESSAGE_STATUS.SENT,
  sendStatus: MESSAGE_STATUS.SENT,
} as const
const ended = {
  callId: 'call',
  channel: 'demo',
  callerUserId: 'alice',
  calleeUserId: 'bob',
  callType: 1,
  duration: 65200,
  reason: 'hangup',
} as const
const invite: UiMessage = {
  ...base,
  type: 'text',
  body: { content: '邀请' },
  ext: { action: 'invite', msgType: 'rtcCallWithAgora', callId: 'call', type: 1 },
}

describe('通话记录', () => {
  beforeEach((ctx) => {
    setCallScope(ctx.task.name, 'alice')
    i18n.global.locale.value = 'zh-CN'
  })
  it('识别 UniApp 自定义记录，优先使用 params 秒数，摘要和气泡随语言变化', () => {
    const msg: UiMessage = {
      ...base,
      type: 'custom',
      body: { event: 'rtcCallRecord', params: { media: 'audio', duration: '3661', callId: 'ab' } },
      ext: { duration: 1 },
    }
    const record = readCallRecord(msg)!
    expect(callLabel(record, true)).toBe('通话时长 01:01:01')
    expect(resolveDemoPreview(msg)).toBe('[音频通话]')
    i18n.global.locale.value = 'en-US'
    expect(resolveDemoPreview(msg)).toBe('[Audio call]')
    expect(callLabel(record, true)).toBe('Duration 01:01:01')
  })
  it('毫秒转秒并合并原始邀请，同一事件只处理一次，切换用户后不复用', () => {
    expect(resolveDemoPreview(invite)).toBe('[视频通话]')
    const msg = finishCall(ended, 'alice', '', 0)!
    expect(msg.conversationId).toBe('bob')
    expect(readCallRecord(invite)?.duration).toBe(65)
    expect(resolveDemoPreview(invite)).toBe('[视频通话]')
    expect(resolveDemoPreview(msg)).toBe(resolveDemoPreview(invite))
    expect(finishCall(ended, 'alice', '', 0)).toBeUndefined()
    setCallScope('other', 'carol')
    expect(readCallRecord(invite)?.duration).toBe(0)
    expect(resolveDemoPreview(invite)).toBe('[视频通话]')
  })
  it('群通话按远端实际加入时间计时，不计入等候时间', () => {
    const group = { ...ended, callType: 2 as const }
    const msg = finishCall(group, 'alice', 'team', 40000, 45000)!
    expect(msg.conversationId).toBe('team')
    expect(readCallRecord(msg)?.duration).toBe(5)
    expect(resolveDemoPreview(msg)).toBe('[视频通话]')
    const canceled = finishCall({ ...group, callId: 'another', callType: 3 }, 'alice', 'team', 0)!
    expect(readCallRecord(canceled)).toMatchObject({
      media: 'audio',
      duration: 0,
      reason: 'cancel',
    })
  })
  it('被叫记录归属主叫会话，未接来电与其他端接听不显示伪时长', () => {
    const msg = finishCall({ ...ended, duration: 0, reason: 'remoteNoResponse' }, 'bob', '', 0)!
    expect(msg.conversationId).toBe('alice')
    expect(callLabel(readCallRecord(msg)!, msg.isSelf)).toBe('未接听')
    expect(
      finishCall({ ...ended, callId: 'other', reason: 'handleOnOtherDevice' }, 'bob', '', 0),
    ).toBeUndefined()
  })
  it('兼容仅含 ext 的历史记录，异常时长安全回退', () => {
    const msg: UiMessage = {
      ...base,
      type: 'custom',
      body: { event: 'rtcCallRecord' },
      ext: { media: 'video', duration: 'NaN', reason: 'remoteRefuse' },
    }
    const record = readCallRecord(msg)!
    expect(callLabel(record, true)).toBe('对方已拒绝')
    expect(callLabel(record, false)).toBe('已拒绝')
    expect(formatDuration(59)).toBe('00:59')
    expect(formatDuration(3600)).toBe('01:00:00')
  })
  it('普通文本、自定义消息和图片保留原摘要处理', () => {
    expect(resolveDemoPreview({ ...invite, ext: {} })).toBeUndefined()
    expect(
      resolveDemoPreview({ ...base, type: 'custom', body: { event: 'other' }, ext: {} }),
    ).toBeUndefined()
    expect(
      resolveDemoPreview({
        ...base,
        type: 'image',
        body: { localUrl: '' },
        ext: { isSticker: true, stickerCode: 'huanxin.biubiu' },
      }),
    ).toBe('[亮个相吧]')
  })
})

<script setup lang="ts">
import { computed } from 'vue'
import { EmCustomMessage, EmIcon, useUIKit, type UiMessage } from '@easemob-community/uikit-im'
import MarkdownStreamMessage from '@/components/ai/MarkdownStreamMessage.vue'
import { useCalls } from '@/composables/useCalls'
import { callLabel, readCallRecord } from '@/utils/callRecord'

defineOptions({ name: 'CallMessage' })
const props = defineProps<{ message: UiMessage }>()
const { stores } = useUIKit()
const record = computed(() => readCallRecord(props.message))
const calls = useCalls()
const clickable = computed(() => !!calls?.canRedial(props.message))
let touchStarted: number | undefined

function redial(event: MouseEvent) {
  // 与 UIKit 消息菜单的 600ms 长按阈值一致，忽略松手后浏览器合成的点击。
  const longPress = touchStarted !== undefined && event.timeStamp - touchStarted >= 600
  touchStarted = undefined
  if (longPress || !clickable.value || !record.value) return
  event.stopPropagation()
  void calls?.start(record.value.media)
}

// 同一通话以跨端漫游记录优先，其次为邀请气泡，最后为本地补录。
const duplicate = computed(() => {
  const msg = props.message
  const id = record.value?.callId
  if (!id || (msg.type === 'custom' && msg.msgServerId)) return false
  return stores.message
    .getMessages(msg.conversationId)
    .some(
      (other) =>
        other.from === msg.from &&
        other.msgServerId &&
        (other.type === 'custom' || msg.type === 'custom') &&
        readCallRecord(other)?.callId === id,
    )
})
</script>

<template>
  <span v-if="duplicate" class="call-message-duplicate" />
  <component
    :is="clickable ? 'button' : 'div'"
    v-else-if="record"
    :type="clickable ? 'button' : undefined"
    :title="clickable ? $t('calls.redial', { mode: $t('calls.' + record.media) }) : undefined"
    class="call-message"
    :class="{ 'call-message--self': message.isSelf }"
    @touchstart.passive="touchStarted = $event.timeStamp"
    @touchcancel="touchStarted = undefined"
    @click="redial"
  >
    <EmIcon
      :name="record.media === 'video' ? 'video' : 'phone'"
      :size="18"
      :aria-label="$t('calls.' + record.media)"
    />
    <span>{{ callLabel(record, message.isSelf) }}</span>
  </component>
  <EmCustomMessage v-else-if="message.type === 'custom'" :message="message" />
  <MarkdownStreamMessage v-else :message="message" />
</template>

<style scoped lang="scss">
.call-message {
  border: 0;
  font: inherit;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 14px;
  border-radius: var(--uikit-bubble-radius, 16px);
  font-size: calc(14px * var(--demo-font-scale, 1));
  font-variant-numeric: tabular-nums;
  color: var(--uikit-bubble-text-other);
  background: var(--uikit-bubble-bg-other);
  &--self {
    color: var(--uikit-bubble-text-self);
    background: var(--uikit-bubble-bg-self);
  }
}
button.call-message {
  cursor: pointer;
  &:hover {
    filter: brightness(0.95);
  }
  &:active {
    opacity: 0.8;
  }
}
</style>

<script setup lang="ts">
import { EmIcon, useClient, useConversation } from '@easemob-community/uikit-im'
import { useCalls } from '@/composables/useCalls'

defineOptions({ name: 'CallActions' })
const { currentUser } = useClient()
const { currentConversation } = useConversation()
const calls = useCalls()
const modes = ['audio', 'video'] as const
</script>

<template>
  <div
    v-if="
      calls &&
      currentConversation &&
      (currentConversation.type === 'groupChat' || currentConversation.id !== currentUser)
    "
    class="call-actions"
    @click.stop
  >
    <button
      v-for="mode in modes"
      :key="mode"
      type="button"
      class="call-actions__button"
      :title="$t('calls.' + mode)"
      :aria-label="$t('calls.' + mode)"
      :disabled="calls.disabled.value"
      @click="calls.start(mode)"
    >
      <EmIcon :name="mode === 'audio' ? 'phone' : 'video'" :size="22" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.call-actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-shrink: 0;
  &__button {
    display: grid;
    place-items: center;
    width: 36px;
    height: 38px;
    border: 0;
    border-radius: var(--demo-component-radius, 8px);
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
    &:enabled:hover {
      background: var(--color-bg-secondary);
      color: var(--color-primary);
    }
    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }
}
</style>

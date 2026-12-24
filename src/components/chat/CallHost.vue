<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { EmAvatar, EmModal } from '@easemob-community/uikit-im'
import {
  callKitLogs,
  EasemobChatCallKitProvider,
  EasemobChatSingleCall,
  EasemobChatGroupCall,
  InvitationNotification,
} from '@easemob-community/callkit-vue3-v5'
import '@easemob-community/callkit-vue3-v5/style.css'
import { useCalls } from '@/composables/useCalls'
import { callClient } from '@/utils/callClient'

defineOptions({ name: 'CallHost' })

// 在 Provider 挂载前开启本地诊断日志，保留初始化阶段的记录。
callKitLogs.setEnabled(true)

const { picker, members, loading, failed, retry, dialing, disabled, start, close } = useCalls()!
const query = ref('')
const selection = ref<string[]>([])
watch(picker, () => {
  query.value = ''
  selection.value = []
})
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return members.value.filter(
    (m) => m.userId.toLowerCase().includes(term) || m.nickname?.toLowerCase().includes(term),
  )
})
</script>

<template>
  <EasemobChatCallKitProvider v-if="callClient" class="call-host" :chat-client="callClient">
    <EasemobChatSingleCall />
    <EasemobChatGroupCall :members="members" />
    <InvitationNotification />
  </EasemobChatCallKitProvider>
  <EmModal
    :show="!!picker"
    :title="$t('calls.pick', { mode: $t('calls.' + (picker?.media ?? 'video')) })"
    :confirm-text="$t('calls.invite', { count: selection.length })"
    :confirm-disabled="disabled || !selection.length"
    :confirm-loading="dialing"
    :confirm-auto-close="false"
    @update:show="!$event && close()"
    @confirm="picker && start(picker.media, selection)"
  >
    <div class="call-picker">
      <input
        v-model="query"
        type="search"
        class="call-picker__search"
        :aria-label="$t('calls.search')"
        :placeholder="$t('calls.search')"
      />
      <div class="call-picker__list">
        <p v-if="loading">{{ $t('calls.loading') }}</p>
        <button v-else-if="failed" class="call-picker__retry" type="button" @click="retry++">
          {{ $t('calls.retry') }}
        </button>
        <p v-else-if="!filtered.length">{{ $t(query ? 'calls.noMatch' : 'calls.empty') }}</p>
        <label v-for="member in filtered" :key="member.userId" class="call-picker__row">
          <input v-model="selection" type="checkbox" :value="member.userId" />
          <EmAvatar
            :name="member.nickname || member.userId"
            :src="member.avatarUrl"
            :size="34"
            shape="circle"
          />
          <span
            >{{ member.nickname || member.userId
            }}<small v-if="member.nickname && member.nickname !== member.userId">{{
              member.userId
            }}</small></span
          >
        </label>
      </div>
    </div>
  </EmModal>
</template>

<style scoped lang="scss">
/* 包内默认背景引用了未随 npm 发布的静态图片。 */
.call-host :deep(.easemob-chat-single-call:not(.is-audio)) {
  background-image: linear-gradient(
    145deg,
    var(--color-primary),
    var(--color-text-secondary)
  ) !important;
}

.call-picker {
  font-size: calc(14px * var(--demo-font-scale, 1));
  color: var(--color-text);
  &__search {
    box-sizing: border-box;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--demo-component-radius, 8px);
    background: var(--color-bg-secondary);
    color: inherit;
    font: inherit;
    outline-color: var(--color-primary);
  }
  &__list {
    margin-top: 10px;
    max-height: min(42dvh, 360px);
    overflow-y: auto;
  }
  &__retry {
    background: transparent;
    color: var(--color-primary);
    font: inherit;
    padding: 12px;
    border: none;
    cursor: pointer;
  }
  &__row {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 50px;
    cursor: pointer;
    &:hover {
      background: var(--color-bg-secondary);
    }
    input {
      width: 18px;
      height: 18px;
      accent-color: var(--color-primary);
      flex-shrink: 0;
    }
    span {
      overflow-wrap: anywhere;
    }
    small {
      display: block;
      color: var(--color-text-secondary);
    }
  }
}
</style>

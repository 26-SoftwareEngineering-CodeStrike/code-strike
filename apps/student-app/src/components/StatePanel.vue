<script setup lang="ts">
withDefaults(defineProps<{ title: string; message: string; actionLabel?: string; compact?: boolean }>(), { actionLabel: '', compact: false })
defineEmits<{ (event: 'action'): void }>()
</script>

<template>
  <view class="state m3-enter" :class="{ 'state--compact': compact }">
    <view class="state__signal"><text>CS</text></view>
    <view class="state__copy"><text class="state__title">{{ title }}</text><text class="state__message">{{ message }}</text></view>
    <button v-if="actionLabel" class="state__action" @click="$emit('action')">{{ actionLabel }}</button>
  </view>
</template>

<style scoped>
.state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 28px 22px;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-radius: 26px;
  box-shadow: var(--m3-shadow-soft);
}
.state--compact { display: grid; grid-template-columns: 44px 1fr; gap: 12px; padding: 18px; border-radius: 22px; }
.state__signal {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  color: var(--m3-on-tertiary);
  background: var(--m3-tertiary);
  border-radius: 16px;
  font-size: 13px;
  font-weight: 850;
}
.state__copy { min-width: 0; }
.state__title { display: block; margin-top: 15px; color: var(--m3-on-surface); font-size: 19px; font-weight: 800; line-height: 1.3; letter-spacing: -0.02em; }
.state--compact .state__title { margin-top: 0; font-size: 16px; }
.state__message { display: block; margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 14px; line-height: 1.5; }
.state__action {
  min-height: 44px;
  margin: 20px 0 0;
  padding: 0 22px;
  color: var(--m3-on-primary);
  background: var(--m3-primary);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.2;
}
.state__action:active { border-radius: 14px; }
.state--compact .state__action { grid-column: 2; justify-self: start; margin-top: 4px; }
</style>

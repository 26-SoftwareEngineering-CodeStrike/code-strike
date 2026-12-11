<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PrototypeActor } from '@codestrike/contracts'
import { t } from '../i18n/index'

const props = withDefaults(defineProps<{ actors: PrototypeActor[]; selectedId: string; compact?: boolean; overlay?: boolean; open?: boolean }>(), { compact: false, overlay: false, open: false })
const emit = defineEmits<{ (event: 'select', actorId: string): void; (event: 'close'): void }>()
const expanded = ref(false)
const selectedLabel = computed(() => props.actors.find((actor) => actor.id === props.selectedId)?.label || t('persona.selectActor'))
</script>

<template>
  <view v-if="overlay" v-show="open" class="persona-overlay">
    <button class="persona-overlay__backdrop m3-scrim-enter" :aria-label="t('persona.close')" @click="emit('close')" />
    <view class="persona persona--sheet m3-sheet-enter" role="dialog" :aria-label="t('persona.title')">
      <view class="persona__handle" aria-hidden="true" />
      <view class="persona__sheet-head"><view><text class="persona__label">{{ t('persona.title') }}</text><text class="persona__selected">{{ t('persona.demoActor', { label: selectedLabel }) }}</text></view><button class="persona__close" :aria-label="t('persona.close')" @click="emit('close')">×</button></view>
      <slot name="tools" />
      <scroll-view class="persona__scroll" scroll-x :show-scrollbar="false"><view class="persona__items"><button v-for="actor in actors" :key="actor.id" class="persona__button" :class="{ 'persona__button--active': selectedId === actor.id }" @click="emit('select', actor.id)">{{ actor.label }}</button></view></scroll-view>
      <text class="persona__note">{{ t('persona.note') }}</text>
    </view>
  </view>
  <view v-else class="persona" :class="{ 'persona--compact': compact }">
    <button class="persona__trigger" :aria-expanded="expanded" @click="expanded = !expanded"><view><text class="persona__label">{{ t('persona.title') }}</text><text class="persona__selected">{{ t('persona.demoActor', { label: selectedLabel }) }}</text></view><text class="persona__chevron">{{ expanded ? '−' : '+' }}</text></button>
    <view v-show="expanded" class="persona__body"><slot name="tools" /><scroll-view class="persona__scroll" scroll-x :show-scrollbar="false"><view class="persona__items"><button v-for="actor in actors" :key="actor.id" class="persona__button" :class="{ 'persona__button--active': selectedId === actor.id }" @click="emit('select', actor.id)">{{ actor.label }}</button></view></scroll-view><text class="persona__note">{{ t('persona.note') }}</text></view>
  </view>
</template>

<style scoped>
.persona { overflow: hidden; background: var(--m3-surface-container-low); border: 1px dashed var(--m3-outline); border-radius: 22px; }
.persona__trigger { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 52px; margin: 0; padding: 10px 16px; text-align: left; color: var(--m3-on-surface-soft); background: var(--m3-surface-container); border-radius: 0; }
.persona__label, .persona__selected, .persona__note { display: block; }
.persona__label { color: var(--m3-on-surface); font-size: 16px; font-weight: 800; }
.persona__selected { margin-top: 2px; color: var(--m3-on-surface-variant); font-size: 13px; }
.persona__chevron { color: var(--m3-primary); font-size: 22px; font-weight: 700; }
.persona__body { padding: 4px 0 14px; border-top: 1px dashed var(--m3-outline-variant); }
.persona-overlay { position: fixed; z-index: 45; inset: 0; display: flex; align-items: flex-end; justify-content: center; }
.persona-overlay__backdrop { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 100%; margin: 0; padding: 0; background: var(--m3-scrim); border-radius: 0; }
.persona--sheet {
  position: relative;
  width: 100%;
  max-width: 680px;
  max-height: 76vh;
  padding: 12px 0 22px;
  padding-bottom: calc(22px + constant(safe-area-inset-bottom));
  padding-bottom: calc(22px + env(safe-area-inset-bottom));
  overflow: auto;
  background: var(--m3-sheet-bg);
  border: 0;
  border-top: 1px solid var(--m3-outline-variant);
  border-radius: 28px 28px 0 0;
  box-shadow: 0 -14px 40px rgba(0, 0, 0, 0.16);
}
.persona__handle { width: 38px; height: 4px; margin: 0 auto 14px; background: var(--m3-outline); border-radius: 999px; opacity: 0.7; }
.persona__sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 18px 12px; }
.persona__close { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; color: var(--m3-on-surface-soft); background: var(--m3-surface-container-high); border-radius: 999px; font-size: 24px; line-height: 44px; }
.persona__close:active { border-radius: 14px; }
.persona__scroll { margin-top: 10px; white-space: nowrap; }
.persona__items { display: inline-flex; gap: 8px; padding: 0 18px; }
.persona__button { min-height: 44px; margin: 0; padding: 0 16px; color: var(--m3-on-surface-soft); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 14px; font-size: 14px; font-weight: 700; line-height: 1.2; }
.persona__button--active { color: var(--m3-on-primary); background: var(--m3-primary); border-color: var(--m3-primary); border-radius: 999px; font-weight: 800; }
.persona__note { margin-top: 12px; padding: 0 18px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.45; }
.persona--compact .persona__note { display: none; }
</style>

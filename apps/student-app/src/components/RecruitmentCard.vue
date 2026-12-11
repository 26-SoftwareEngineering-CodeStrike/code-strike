<script setup lang="ts">
import type { RecruitmentSummary } from '@codestrike/contracts'
import { locale, t, tStatus } from '../i18n/index'
import StatusBadge from './StatusBadge.vue'
const props = defineProps<{ recruitment: RecruitmentSummary }>()
defineEmits<{ (event: 'open', id: string): void }>()
function availabilityLabel() {
  if (locale.value === 'zh-CN') return tStatus(props.recruitment.availability)
  return ({ Open: 'Open', Full: 'Full', ManuallyClosed: 'Closed', RegistrationClosed: 'Registration closed', Delisted: 'Delisted' } as const)[props.recruitment.availability]
}
function availabilityTone(): 'positive' | 'warning' | 'danger' | 'neutral' { if (props.recruitment.availability === 'Open') return 'positive'; if (props.recruitment.availability === 'Full') return 'danger'; return 'warning' }
</script>

<template>
  <button class="recruitment m3-enter" @click="$emit('open', recruitment.id)">
    <view class="recruitment__rail"><StatusBadge :label="availabilityLabel()" :tone="availabilityTone()" /><text class="recruitment__match">{{ recruitment.matchStatus === 'Matched' ? t('recCard.skillsOverlap') : t('recCard.noSkillOverlap') }}</text></view>
    <text class="recruitment__name">{{ recruitment.name }}</text><text class="recruitment__summary">{{ recruitment.summary }}</text>
    <view class="recruitment__skills"><text v-for="skill in recruitment.requiredSkills" :key="skill" class="skill">{{ skill }}</text></view>
    <view class="recruitment__footer"><view><text class="recruitment__capacity">{{ t('recCard.members', { count: recruitment.memberCount, capacity: recruitment.capacity }) }}</text><text class="recruitment__captain">{{ t('recCard.captain', { username: recruitment.captainUsername }) }}</text></view><view class="recruitment__go" aria-hidden="true"><text class="recruitment__arrow">›</text></view></view>
  </button>
</template>

<style scoped>
.recruitment {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 20px;
  text-align: left;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-radius: 26px;
  box-shadow: var(--m3-shadow-soft);
}
.recruitment:active { transform: scale(0.978); border-radius: 20px; }
.recruitment__rail { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.recruitment__match { color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 700; }
.recruitment__name { display: block; margin-top: 12px; color: var(--m3-on-surface); font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
.recruitment__summary { display: block; margin-top: 7px; color: var(--m3-on-surface-variant); font-size: 14px; line-height: 1.5; }
.recruitment__skills { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }
.skill { padding: 5px 11px; color: var(--m3-on-secondary-container); background: var(--m3-secondary-container); border-radius: 999px; font-size: 12px; font-weight: 750; }
.recruitment__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  padding: 11px 12px 11px 14px;
  background: var(--m3-surface-container);
  border-radius: 16px;
}
.recruitment__capacity, .recruitment__captain { display: block; }
.recruitment__capacity { color: var(--m3-on-surface); font-size: 14px; font-weight: 800; }
.recruitment__captain { margin-top: 2px; color: var(--m3-on-surface-subtle); font-size: 12px; font-weight: 600; }
.recruitment__go { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex: 0 0 auto; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; }
.recruitment__arrow { font-size: 22px; font-weight: 700; line-height: 1; transform: translateY(-1px); }
</style>

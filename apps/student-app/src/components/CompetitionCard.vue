<script setup lang="ts">
import { computed } from 'vue'
import type { CompetitionSummary } from '@codestrike/contracts'
import { t } from '../i18n/index'
import StatusBadge from './StatusBadge.vue'
const props = defineProps<{ competition: CompetitionSummary }>()
defineEmits<{ (event: 'open', id: string): void }>()
const deadlineLabel = (value: string) => value.slice(0, 10)

/**
 * The backend decides open/closed by comparing the stored UTC deadline with the
 * current UTC time, so the countdown counts UTC calendar days rather than the
 * viewer's local days. An unparseable deadline falls back to the plain state
 * label rather than inventing a number.
 */
const countdown = computed(() => {
  if (props.competition.deadlineStatus !== 'BeforeDeadline') {
    return { label: t('compCard.closedShort'), tone: 'warning' as const }
  }
  const deadline = Date.parse(props.competition.registrationDeadline)
  if (Number.isNaN(deadline)) {
    return { label: t('compCard.open'), tone: 'positive' as const }
  }
  const now = new Date()
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const target = new Date(deadline)
  const deadlineUtc = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate())
  const days = Math.round((deadlineUtc - todayUtc) / 86_400_000)
  if (days <= 0) return { label: t('compCard.closesToday'), tone: 'warning' as const }
  return { label: t('compCard.daysLeft', { count: days }), tone: 'positive' as const }
})
</script>

<template>
  <button class="card" @click="$emit('open', competition.id)">
    <view class="card__accent" :class="`card__accent--${competition.coverTone.toLowerCase()}`" />
    <view class="card__body">
      <view class="card__rail"><text class="card__category">{{ competition.category }}</text><StatusBadge :label="countdown.label" :tone="countdown.tone" /></view>
      <text class="card__title">{{ competition.title }}</text>
      <text class="card__eligibility">{{ competition.eligibilitySummary }}</text>
      <view class="card__meta"><view><text class="card__meta-label">{{ t('compCard.deadline') }}</text><text class="card__meta-value">{{ deadlineLabel(competition.registrationDeadline) }}</text></view><text class="card__arrow">›</text></view>
    </view>
  </button>
</template>

<style scoped>
.card { position: relative; display: flex; align-items: stretch; justify-content: flex-start; width: 100%; min-height: 0; margin: 0; padding: 0; overflow: hidden; text-align: left; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 18px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.card__accent { width: 6px; flex: 0 0 auto; background: #2563eb; }
.card__accent--amber { background: #d69e2e; }.card__accent--forest { background: #16856b; }
.card__body { flex: 1; min-width: 0; padding: 18px; }
.card__rail { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.card__category { display: inline-flex; align-items: center; min-height: 24px; max-width: 100%; padding: 3px 9px; overflow: hidden; color: #344054; background: #eef3f8; border: 1px solid #dfe4ea; border-radius: 7px; font-size: 12px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.card__title { display: block; margin-top: 13px; color: #14213d; font-size: 20px; font-weight: 750; line-height: 1.3; }
.card__eligibility { display: block; margin-top: 8px; color: #667085; font-size: 15px; line-height: 1.5; }
.card__meta { display: flex; align-items: flex-end; justify-content: space-between; margin-top: 16px; padding-top: 14px; border-top: 1px solid #e7ebf0; }
.card__meta-label,.card__meta-value { display: block; }.card__meta-label { color: #8993a4; font-size: 12px; }.card__meta-value { margin-top: 3px; color: #344054; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }.card__arrow { color: #2563eb; font-size: 28px; line-height: 1; }
</style>

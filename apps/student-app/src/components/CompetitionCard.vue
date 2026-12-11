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
  <button class="card m3-enter" @click="$emit('open', competition.id)">
    <view class="card__accent" :class="`card__accent--${competition.coverTone.toLowerCase()}`" />
    <view class="card__body">
      <view class="card__rail">
        <text class="card__category">{{ competition.category }}</text>
        <StatusBadge :label="countdown.label" :tone="countdown.tone" />
      </view>
      <text class="card__title">{{ competition.title }}</text>
      <text class="card__eligibility">{{ competition.eligibilitySummary }}</text>
      <view class="card__meta">
        <view>
          <text class="card__meta-label">{{ t('compCard.deadline') }}</text>
          <text class="card__meta-value">{{ deadlineLabel(competition.registrationDeadline) }}</text>
        </view>
        <view class="card__go" aria-hidden="true"><text class="card__arrow">›</text></view>
      </view>
    </view>
  </button>
</template>

<style scoped>
.card {
  position: relative;
  display: flex;
  align-items: stretch;
  justify-content: flex-start;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 10px 10px 10px 10px;
  overflow: hidden;
  text-align: left;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-radius: 26px;
  box-shadow: var(--m3-shadow-soft);
}
.card:active {
  transform: scale(0.978);
  border-radius: 20px;
}
.card__accent {
  width: 7px;
  flex: 0 0 auto;
  border-radius: 999px;
  background: var(--m3-primary);
}
.card__accent--amber { background: var(--m3-warning); }
.card__accent--forest { background: var(--m3-success); }
.card__body { flex: 1; min-width: 0; padding: 10px 12px 10px 14px; }
.card__rail { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.card__category {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  max-width: 100%;
  padding: 4px 11px;
  overflow: hidden;
  color: var(--m3-on-secondary-container);
  background: var(--m3-secondary-container);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card__title {
  display: block;
  margin-top: 12px;
  color: var(--m3-on-surface);
  font-size: 20px;
  font-weight: 800;
  line-height: 1.28;
  letter-spacing: -0.02em;
}
.card__eligibility {
  display: block;
  margin-top: 7px;
  color: var(--m3-on-surface-variant);
  font-size: 14px;
  line-height: 1.5;
}
.card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  padding: 11px 12px 11px 14px;
  background: var(--m3-surface-container);
  border-radius: 16px;
}
.card__meta-label,
.card__meta-value { display: block; }
.card__meta-label { color: var(--m3-on-surface-subtle); font-size: 11px; font-weight: 700; }
.card__meta-value { margin-top: 2px; color: var(--m3-on-surface); font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
.card__go {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  color: var(--m3-on-primary-container);
  background: var(--m3-primary-container);
  border-radius: 999px;
}
.card__arrow { font-size: 22px; font-weight: 700; line-height: 1; transform: translateY(-1px); }
</style>

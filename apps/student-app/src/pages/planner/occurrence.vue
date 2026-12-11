<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { PlannerOccurrence, SchoolPeriod } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { formatPlannerDeadline, formatPlannerTime } from '../../api/planner'
import { getWeekdays, locale, t, tFeedback, tPlannerType } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const occurrence = ref<PlannerOccurrence>()
const id = ref('')
const title = ref('')
const actualDate = ref('')
const startTime = ref('')
const endTime = ref('')
const startWeek = ref('1')
const weekdayIndex = ref(0)
const startPeriodIndex = ref(0)
const endPeriodIndex = ref(0)
const periods = ref<SchoolPeriod[]>([])
const room = ref('')
const description = ref('')
const deadline = ref('')
const error = ref('')
const feedback = ref('')
const feedbackError = ref(false)
const busy = ref(false)

const weekdays = computed(() => getWeekdays())
const apiCourseMode = computed(() => !personaAvailable && occurrence.value?.type === 'Course')
const periodOptions = computed(() =>
  periods.value.map((period) => ({
    ...period,
    label: periodRangeLabel(period),
  })),
)

function periodRangeLabel(period?: SchoolPeriod) {
  if (!period) return ''
  const base = t('course.period', { period: period.period })
  const start = formatPlannerTime(period.startTime)
  const end = formatPlannerTime(period.endTime)
  if (start && end) return `${base} · ${start}–${end}`
  return start ? `${base} · ${start}` : base
}

onLoad(async (options) => {
  id.value = typeof options?.id === 'string' ? decodeURIComponent(options.id) : ''
  try {
    periods.value = await api.listSchoolPeriods()
  } catch (failure) {
    const panel = toStatePanel(failure)
    error.value = `${panel.title}${locale.value === 'zh-CN' ? '：' : '. '}${panel.message}`
    return
  }
  await load()
})

function applyOccurrence(row: PlannerOccurrence) {
  occurrence.value = row
  title.value = row.title
  actualDate.value = row.actualDate
  startTime.value = formatPlannerTime(row.startTime)
  endTime.value = formatPlannerTime(row.endTime)
  room.value = row.room || ''
  description.value = row.description || ''
  deadline.value = formatPlannerDeadline(row.deadline)
  if (row.startWeek !== undefined) startWeek.value = String(row.startWeek)
  if (row.weekday !== undefined) weekdayIndex.value = Math.max(0, Math.min(6, row.weekday - 1))
  if (row.startPeriod !== undefined) {
    const found = periods.value.findIndex((p) => p.period === row.startPeriod)
    startPeriodIndex.value = found >= 0 ? found : Math.max(0, row.startPeriod - 1)
  }
  if (row.endPeriod !== undefined) {
    const found = periods.value.findIndex((p) => p.period === row.endPeriod)
    endPeriodIndex.value = found >= 0 ? found : Math.max(0, row.endPeriod - 1)
  }
}

async function load() {
  error.value = ''
  const result = await api.getPlannerOccurrence(id.value)
  if (!result.ok || !result.data) {
    error.value = tFeedback(result.message, result.code)
    return
  }
  applyOccurrence(result.data)
}

function pickDate(event: { detail: { value: string } }) {
  actualDate.value = event.detail.value
}
function pickStartTime(event: { detail: { value: string } }) {
  startTime.value = event.detail.value
}
function pickEndTime(event: { detail: { value: string } }) {
  endTime.value = event.detail.value
}
function pickDeadline(event: { detail: { value: string } }) {
  deadline.value = event.detail.value
}

async function save() {
  if (busy.value || !occurrence.value) return
  busy.value = true
  feedback.value = ''
  feedbackError.value = false
  try {
    const result = await api.updatePlannerOccurrence(id.value, {
      title: title.value,
      actualDate: actualDate.value,
      startTime: startTime.value || undefined,
      endTime: endTime.value || undefined,
      ...(apiCourseMode.value
        ? {
            startWeek: Number(startWeek.value),
            weekday: weekdayIndex.value + 1,
            startPeriod: periods.value[startPeriodIndex.value]?.period || 1,
            endPeriod: periods.value[endPeriodIndex.value]?.period || 1,
          }
        : {}),
      room: room.value,
      description: description.value,
      deadline: deadline.value || undefined,
      clearDeadline: occurrence.value.type === 'Todo' && !deadline.value,
    })
    feedback.value = tFeedback(result.message, result.code)
    feedbackError.value = !result.ok
    if (result.ok && result.data) applyOccurrence(result.data)
  } finally {
    busy.value = false
  }
}

async function toggle() {
  if (busy.value || !occurrence.value) return
  busy.value = true
  feedback.value = ''
  feedbackError.value = false
  try {
    const result = await api.togglePlannerTodo(id.value, !occurrence.value.completed)
    feedback.value = tFeedback(result.message, result.code)
    feedbackError.value = !result.ok
    if (result.ok && result.data) applyOccurrence(result.data)
  } finally {
    busy.value = false
  }
}

function remove() {
  uni.showModal({
    title: t('occurrence.deleteTitle'),
    content: t('occurrence.deleteContent'),
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    success: async (modal) => {
      if (!modal.confirm || busy.value) return
      busy.value = true
      feedback.value = ''
      feedbackError.value = false
      try {
        const result = await api.deletePlannerOccurrence(id.value)
        feedback.value = tFeedback(result.message, result.code)
        feedbackError.value = !result.ok
        if (result.ok) setTimeout(() => uni.navigateBack(), 400)
      } finally {
        busy.value = false
      }
    },
  })
}
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :eyebrow="t('course.eyebrow')" :title="t('occurrence.title')" />
    <view class="content">
      <StatePanel v-if="error" :title="t('occurrence.unavailable')" :message="error" />
      <view v-else-if="occurrence" class="form">
        <view class="identity"><text>{{ tPlannerType(occurrence.type) }}</text><text v-if="personaAvailable || occurrence.occurrenceCount > 1">{{ t('occurrence.counter', { current: occurrence.occurrenceNumber, total: occurrence.occurrenceCount }) }}</text><text v-else>{{ occurrence.actualDate }}</text></view>
        <text class="label">{{ t('plannerItem.title') }}</text><input v-model="title" />

        <template v-if="apiCourseMode">
          <text class="label">{{ t('course.startWeekNumber') }}</text>
          <input v-model="startWeek" type="number" />
          <text class="label">{{ t('course.weekday') }}</text>
          <picker :range="weekdays" :value="weekdayIndex" @change="weekdayIndex = Number(($event as any).detail.value)">
            <view class="input">{{ weekdays[weekdayIndex] }}</view>
          </picker>
          <view class="split">
            <view>
              <text class="label">{{ t('course.startPeriod') }}</text>
              <picker :range="periodOptions" range-key="label" :value="startPeriodIndex" @change="startPeriodIndex = Number(($event as any).detail.value)">
                <view class="input">{{ periodRangeLabel(periods[startPeriodIndex]) }}</view>
              </picker>
            </view>
            <view>
              <text class="label">{{ t('course.endPeriod') }}</text>
              <picker :range="periodOptions" range-key="label" :value="endPeriodIndex" @change="endPeriodIndex = Number(($event as any).detail.value)">
                <view class="input">{{ periodRangeLabel(periods[endPeriodIndex]) }}</view>
              </picker>
            </view>
          </view>
          <text class="label">{{ t('course.classroom') }}</text><input v-model="room" />
        </template>

        <template v-else>
          <text class="label">{{ t('occurrence.actualDate') }}</text><picker mode="date" :value="actualDate" @change="pickDate"><view class="input">{{ actualDate }}</view></picker>
          <view v-if="occurrence.type !== 'Todo'" class="split"><view><text class="label">{{ t('plannerItem.startTime') }}</text><picker mode="time" :value="startTime" @change="pickStartTime"><view class="input">{{ startTime }}</view></picker></view><view><text class="label">{{ t('plannerItem.endTime') }}</text><picker mode="time" :value="endTime" @change="pickEndTime"><view class="input">{{ endTime }}</view></picker></view></view>
          <template v-if="occurrence.type === 'Course'"><text class="label">{{ t('course.classroom') }}</text><input v-model="room" /></template>
          <template v-else-if="personaAvailable || occurrence.type === 'Todo'">
            <text class="label">{{ t('plannerItem.description') }}</text><textarea v-model="description" />
            <template v-if="occurrence.type === 'Todo'">
              <text class="label">{{ t('plannerItem.deadline') }}</text>
              <picker mode="date" :value="deadline || actualDate" @change="pickDeadline"><view class="input">{{ deadline || t('plannerItem.noDeadline') }}</view></picker>
              <button v-if="deadline" class="clear-deadline" @click="deadline = ''">{{ t('plannerItem.clearDeadline') }}</button>
            </template>
          </template>
        </template>

        <button class="save" :disabled="busy" @click="save">{{ t('occurrence.save') }}</button>
        <button v-if="occurrence.type === 'Todo'" class="complete" :disabled="busy" @click="toggle">{{ occurrence.completed ? t('occurrence.markNotCompleted') : t('occurrence.markCompleted') }}</button>
        <button class="delete" :disabled="busy" @click="remove">{{ t('occurrence.delete') }}</button>
        <text class="scope">{{ t('occurrence.scope') }}</text><text class="stable">{{ t('occurrence.stableId', { id: occurrence.id }) }}</text>
      </view>
      <text v-if="feedback" class="feedback" :class="{ 'feedback--error': feedbackError }">{{ feedback }}</text>
    </view>
  </view>
</template>

<style scoped>
.content { max-width:820px; margin:0 auto; padding:20px 16px 40px; }.form,.feedback { margin-top:14px; padding:18px; border-radius: 24px; }.form { background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.identity { display:flex; flex-wrap:wrap; gap:7px 12px; padding:12px; color:var(--m3-on-primary-container); background:var(--m3-primary-container); border-radius:10px; font-size:13px; font-weight:700; }.label,.scope,.stable { display:block; }.label { margin-top:18px; color:var(--m3-on-surface-soft); font-size:14px; font-weight:700; letter-spacing:0; }.input,input,textarea { width:100%; min-height:46px; margin-top:7px; padding:12px 13px; color:var(--m3-on-surface); background:var(--m3-surface-container); border:1px solid var(--m3-outline-variant); border-radius: 16px; font-size:15px; }.textarea { height:105px; }.split { display:grid; grid-template-columns:1fr 1fr; gap:10px; }.clear-deadline { min-height:40px; margin:8px 0 0; padding:0 12px; color:var(--m3-on-surface-soft); background:var(--m3-surface-container); border-radius:9px; font-size:13px; font-weight:700; }.save,.complete,.delete { width:100%; min-height:48px; margin:14px 0 0; border-radius: 16px; font-size:14px; font-weight:700; }.save { color: var(--m3-on-primary); background:var(--m3-primary); }.complete { color:var(--m3-on-success-container); background:var(--m3-success-container); }.delete { margin-top:22px; color: var(--m3-on-primary); background:var(--m3-danger); }.scope { margin-top:13px; color:var(--m3-on-surface-variant); font-size:13px; line-height:1.45; text-align:left; }.stable { margin-top:6px; color:var(--m3-on-surface-subtle); font-size:12px; word-break:break-all; }.feedback { display:block; color:var(--m3-on-success-container); background:var(--m3-success-container); border:1px solid var(--m3-success-border); font-size:14px; }.feedback--error { color:var(--m3-on-danger-container); background:var(--m3-danger-container); border-color:var(--m3-danger-border); } @media(max-width:360px){.split{grid-template-columns:1fr}} @media(min-width:680px){.content{padding:28px 40px 48px}}
/* Retained from the removed legacy block: not duplicated by the rules above. */
.stable { width: 100%; }
textarea { height: 130rpx; }
.save,.complete,.delete { padding: 20rpx; }
</style>

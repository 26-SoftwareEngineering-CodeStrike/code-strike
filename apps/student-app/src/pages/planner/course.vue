<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { SchoolPeriod } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { formatPlannerTime, resolveCoursePreviewDate, setPendingPlannerFocusDate, todayLocalIso } from '../../api/planner'
import { getWeekdays, locale, t, tFeedback } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const name = ref('')
const startWeek = ref('2026-10-26')
const startWeekNumber = ref('1')
const weekdayIndex = ref(1)
const startPeriodIndex = ref(personaAvailable ? 2 : 0)
const endPeriodIndex = ref(personaAvailable ? 3 : 1)
const room = ref('')
const repeatIndex = ref(3)
const periods = ref<SchoolPeriod[]>([])
const feedback = ref('')
const feedbackError = ref(false)
const saving = ref(false)
const loadError = ref('')
const selectedDate = ref(todayLocalIso())
const semesterStartDate = ref('')
const weekOneMonday = ref('')
const preSemesterClamped = ref(false)
const createdDates = ref<string[]>([])

const weekdays = computed(() => getWeekdays())
const repeats = Array.from({ length: 12 }, (_, i) => i + 1)
const resolvedFirstDate = computed(() =>
  resolveCoursePreviewDate(weekOneMonday.value, Number(startWeekNumber.value), weekdayIndex.value + 1),
)
const periodOptions = computed(() =>
  periods.value.map((period) => ({
    ...period,
    label: periodRangeLabel(period),
  })),
)
const preview = computed(() => t('course.preview', { count: repeats[repeatIndex.value] }))
const createdSummary = computed(() => {
  if (createdDates.value.length === 0) return ''
  const [first, ...rest] = createdDates.value
  return rest.length === 0
    ? t('course.createdSingle', { first })
    : t('course.createdMulti', { first, rest: rest.length, last: rest[rest.length - 1] })
})

onLoad(async (options) => {
  if (typeof options?.date === 'string') {
    selectedDate.value = options.date
    startWeek.value = weekMonday(options.date)
  }
  try {
    if (personaAvailable) {
      periods.value = await api.listSchoolPeriods()
      return
    }
    // The server owns the timetable and the teaching week, so the form starts
    // from the week and the weekday of the date the planner was left on.
    const timetable = await api.getPlannerTimetable(selectedDate.value)
    periods.value = timetable.periods
    semesterStartDate.value = timetable.semesterStartDate
    weekOneMonday.value = timetable.weekOneMonday
    if (timetable.startWeek !== undefined && timetable.startWeek >= 1) {
      startWeekNumber.value = String(timetable.startWeek)
      preSemesterClamped.value = false
    } else if (timetable.startWeek !== undefined && timetable.startWeek < 1) {
      startWeekNumber.value = '1'
      preSemesterClamped.value = true
    }
    if (timetable.weekday !== undefined) {
      weekdayIndex.value = Math.max(0, Math.min(6, timetable.weekday - 1))
    }
  } catch (error) {
    const panel = toStatePanel(error)
    loadError.value = `${panel.title}${locale.value === 'zh-CN' ? '：' : '. '}${panel.message}`
  }
})

function weekMonday(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - (day - 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function periodRangeLabel(period?: SchoolPeriod) {
  if (!period) return ''
  const base = t('course.period', { period: period.period })
  const start = formatPlannerTime(period.startTime)
  const end = formatPlannerTime(period.endTime)
  if (start && end) return `${base} · ${start}–${end}`
  return start ? `${base} · ${start}` : base
}

function periodLabel(period?: SchoolPeriod) {
  return periodRangeLabel(period)
}

function endPeriodLabel(period?: SchoolPeriod) {
  return periodRangeLabel(period)
}

function openCreatedDate() {
  const target = createdDates.value[0]
  if (!target) return
  uni.navigateTo({ url: `/pages/planner/index?date=${target}` })
}

async function save() {
  if (saving.value) return
  saving.value = true
  feedback.value = ''
  feedbackError.value = false
  createdDates.value = []
  try {
    const parsedWeek = Number(startWeekNumber.value)
    const result = await api.createCourse({
      name: name.value,
      actualStartWeek: startWeek.value,
      ...(!personaAvailable ? { startWeek: parsedWeek } : {}),
      weekday: weekdayIndex.value + 1,
      startPeriod: periods.value[startPeriodIndex.value]?.period || 1,
      endPeriod: periods.value[endPeriodIndex.value]?.period || 1,
      room: room.value,
      repeatCount: repeats[repeatIndex.value],
    })
    feedback.value = tFeedback(result.message, result.code)
    feedbackError.value = !result.ok
    if (result.ok && result.data) {
      createdDates.value = result.data.occurrences.map((occurrence) => occurrence.actualDate)
      if (createdDates.value[0]) {
        setPendingPlannerFocusDate(createdDates.value[0])
      }
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <view class="page-shell">
    <CsHeader back :eyebrow="t('course.eyebrow')" :title="t('course.title')" />
    <view class="content">
      <view class="intro">
        <text class="intro__title">{{ t('course.introTitle') }}</text>
        <text class="intro__copy">{{ t('course.introCopy') }}</text>
      </view>
      <view class="notice">
        {{ personaAvailable ? t('course.mockNotice') : t('course.apiNotice') }}
      </view>
      <view class="form">
        <text class="label">{{ t('course.name') }}</text>
        <input v-model="name" class="field-course-name" :placeholder="t('course.namePlaceholder')" />
        <template v-if="personaAvailable">
          <text class="label">{{ t('course.actualStartWeek') }}</text>
          <picker mode="date" :value="startWeek" @change="startWeek = ($event as any).detail.value">
            <view class="input">{{ startWeek }}</view>
          </picker>
        </template>
        <template v-else>
          <text class="label">{{ t('course.startWeekNumber') }}</text>
          <input v-model="startWeekNumber" class="field-course-week" type="number" placeholder="1" />
          <text class="hint">{{ t('course.weekHint', { week: startWeekNumber, start: semesterStartDate, date: selectedDate }) }}</text>
          <text v-if="resolvedFirstDate" class="hint hint--resolved">{{ t('course.resolvedPreview', { week: startWeekNumber, weekday: weekdays[weekdayIndex], date: resolvedFirstDate }) }}</text>
          <text v-if="preSemesterClamped && resolvedFirstDate" class="hint hint--warn">{{ t('course.preSemesterNotice', { selected: selectedDate, start: semesterStartDate, resolved: resolvedFirstDate }) }}</text>
        </template>
        <text class="label">{{ t('course.weekday') }}</text>
        <picker :range="weekdays" :value="weekdayIndex" @change="weekdayIndex = Number(($event as any).detail.value)">
          <view class="input">{{ weekdays[weekdayIndex] }}</view>
        </picker>
        <view class="split">
          <view>
            <text class="label">{{ t('course.startPeriod') }}</text>
            <picker :range="periodOptions" range-key="label" :value="startPeriodIndex" @change="startPeriodIndex = Number(($event as any).detail.value)">
              <view class="input">{{ periodLabel(periods[startPeriodIndex]) }}</view>
            </picker>
          </view>
          <view>
            <text class="label">{{ t('course.endPeriod') }}</text>
            <picker :range="periodOptions" range-key="label" :value="endPeriodIndex" @change="endPeriodIndex = Number(($event as any).detail.value)">
              <view class="input">{{ endPeriodLabel(periods[endPeriodIndex]) }}</view>
            </picker>
          </view>
        </view>
        <text class="label">{{ t('course.classroom') }}</text>
        <input v-model="room" class="field-course-room" :placeholder="t('course.roomPlaceholder')" />
        <text class="label">{{ t('course.weeklyRepeat') }}</text>
        <picker :range="repeats" :value="repeatIndex" @change="repeatIndex = Number(($event as any).detail.value)">
          <view class="input">{{ t('course.weeksCount', { count: repeats[repeatIndex] }) }}</view>
        </picker>
        <text class="preview">{{ preview }}</text>
        <button class="save" :disabled="saving || loadError !== ''" @click="save">{{ saving ? t('common.saving') : t('course.save') }}</button>
      </view>
      <view v-if="loadError" class="feedback feedback--error">{{ loadError }}</view>
      <view v-if="createdSummary" class="feedback">
        <text>{{ createdSummary }}</text>
        <button class="goto" @click="openCreatedDate">{{ t('course.openInPlanner', { date: createdDates[0] }) }}</button>
      </view>
      <text v-if="feedback" class="feedback" :class="{ 'feedback--error': feedbackError }">{{ feedback }}</text>
    </view>
  </view>
</template>

<style scoped>
.content { max-width:820px; margin:0 auto; padding:20px 16px 40px; }
.intro__title,.intro__copy { display:block; }.intro__title { color:#14213d; font-size:26px; font-weight:780; line-height:1.2; }.intro__copy { margin-top:6px; color:#667085; font-size:15px; }
.notice,.form,.feedback { margin-top:14px; padding:16px; border-radius:15px; }.notice { color:#6f4a00; background:#fff8e7; border:1px solid #f1dfae; font-size:14px; line-height:1.45; }.form { background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.label { display:block; margin-top:18px; color:#475467; font-size:14px; font-weight:700; letter-spacing:0; }.label:first-child { margin-top:0; }.input,input { width:100%; min-height:46px; margin-top:7px; padding:12px 13px; color:#14213d; background:#f7f9fb; border:1px solid #dfe4ea; border-radius:11px; font-size:15px; }
.split { display:grid; grid-template-columns:1fr 1fr; gap:10px; }.preview { display:block; margin-top:14px; color:#667085; font-size:13px; }.hint { display:block; margin-top:6px; color:#667085; font-size:13px; line-height:1.45; }.hint--resolved { color:#1e56b3; font-weight:600; }.hint--warn { color:#8a4f00; background:#fff8e7; padding:8px 10px; border-radius:8px; border:1px solid #f1dfae; }.save { display:flex; align-items:center; justify-content:center; width:100%; min-height:48px; margin:20px 0 0; color:#fff; background:#2563eb; border-radius:12px; font-size:15px; font-weight:700; line-height:1.2; }.feedback { display:block; color:#126b57; background:#edf8f4; border:1px solid #cbe9df; font-size:14px; }.feedback--error { color:#8a302b; background:#fff0ee; border-color:#f4cbc6; }.goto { display:block; width:100%; min-height:44px; margin-top:10px; color:#1e56b3; background:#eef4ff; border-radius:10px; font-size:14px; font-weight:700; }
@media(max-width:360px){.split{grid-template-columns:1fr}} @media(min-width:680px){.content{padding:28px 40px 48px}}
</style>

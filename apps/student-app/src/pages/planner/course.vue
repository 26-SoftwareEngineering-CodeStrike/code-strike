<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { SchoolPeriod } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { todayLocalIso } from '../../api/planner'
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
const createdDates = ref<string[]>([])

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const repeats = Array.from({ length: 12 }, (_, i) => i + 1)
const preview = computed(() => repeats[repeatIndex.value] + ' weekly occurrence(s), including the selected start week')
const createdSummary = computed(() => {
  if (createdDates.value.length === 0) return ''
  const [first, ...rest] = createdDates.value
  return rest.length === 0
    ? `The course was created on ${first}.`
    : `The course was created on ${first} and ${rest.length} later week(s), ending on ${rest[rest.length - 1]}.`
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
    if (timetable.startWeek !== undefined && timetable.startWeek >= 1) {
      startWeekNumber.value = String(timetable.startWeek)
    }
    if (timetable.weekday !== undefined) {
      weekdayIndex.value = Math.max(0, Math.min(6, timetable.weekday - 1))
    }
  } catch (error) {
    const panel = toStatePanel(error)
    loadError.value = `${panel.title}. ${panel.message}`
  }
})

function weekMonday(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - (day - 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function periodLabel(period?: SchoolPeriod) {
  if (!period) return ''
  return period.startTime ? `Period ${period.period} · ${period.startTime}` : `Period ${period.period}`
}

function endPeriodLabel(period?: SchoolPeriod) {
  if (!period) return ''
  return period.endTime ? `Period ${period.period} · ${period.endTime}` : `Period ${period.period}`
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
    feedback.value = result.message
    feedbackError.value = !result.ok
    if (result.ok && result.data) {
      createdDates.value = result.data.occurrences.map((occurrence) => occurrence.actualDate)
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <view class="page-shell">
    <CsHeader back eyebrow="Planner" title="Add course" />
    <view class="content">
      <view class="intro">
        <text class="intro__title">Add a repeating course</text>
        <text class="intro__copy">Set the first week, meeting day and period range.</text>
      </view>
      <view class="notice">
        {{
          personaAvailable
            ? 'The period table is an example for this prototype, not an official university timetable.'
            : 'Course dates and clock times are computed by the server from its configured semester start date and period timetable.'
        }}
      </view>
      <view class="form">
        <text class="label">Course name</text>
        <input v-model="name" class="field-course-name" placeholder="e.g. Design Research" />
        <template v-if="personaAvailable">
          <text class="label">Actual start week (Monday)</text>
          <picker mode="date" :value="startWeek" @change="startWeek = ($event as any).detail.value">
            <view class="input">{{ startWeek }}</view>
          </picker>
        </template>
        <template v-else>
          <text class="label">Start week (semester week)</text>
          <input v-model="startWeekNumber" class="field-course-week" type="number" placeholder="1" />
          <text class="hint">Semester week {{ startWeekNumber }} · semester started {{ semesterStartDate }} · you are adding it for {{ selectedDate }}</text>
        </template>
        <text class="label">Weekday</text>
        <picker :range="weekdays" :value="weekdayIndex" @change="weekdayIndex = Number(($event as any).detail.value)">
          <view class="input">{{ weekdays[weekdayIndex] }}</view>
        </picker>
        <view class="split">
          <view>
            <text class="label">Start period</text>
            <picker :range="periods" range-key="period" :value="startPeriodIndex" @change="startPeriodIndex = Number(($event as any).detail.value)">
              <view class="input">{{ periodLabel(periods[startPeriodIndex]) }}</view>
            </picker>
          </view>
          <view>
            <text class="label">End period</text>
            <picker :range="periods" range-key="period" :value="endPeriodIndex" @change="endPeriodIndex = Number(($event as any).detail.value)">
              <view class="input">{{ endPeriodLabel(periods[endPeriodIndex]) }}</view>
            </picker>
          </view>
        </view>
        <text class="label">Classroom · Optional</text>
        <input v-model="room" class="field-course-room" placeholder="Example Room B204" />
        <text class="label">Weekly repeat</text>
        <picker :range="repeats" :value="repeatIndex" @change="repeatIndex = Number(($event as any).detail.value)">
          <view class="input">{{ repeats[repeatIndex] }} weeks</view>
        </picker>
        <text class="preview">{{ preview }}</text>
        <button class="save" :disabled="saving || loadError !== ''" @click="save">{{ saving ? 'Saving…' : 'Save Course' }}</button>
      </view>
      <view v-if="loadError" class="feedback feedback--error">{{ loadError }}</view>
      <view v-if="createdSummary" class="feedback">
        <text>{{ createdSummary }}</text>
        <button class="goto" @click="openCreatedDate">Open {{ createdDates[0] }} in the planner</button>
      </view>
      <text v-if="feedback" class="feedback" :class="{ 'feedback--error': feedbackError }">{{ feedback }}</text>
    </view>
  </view>
</template>

<style scoped>
.content { max-width:820px; margin:0 auto; padding:20px 16px 40px; }
.intro__title,.intro__copy { display:block; }.intro__title { color:#14213d; font-size:26px; font-weight:780; line-height:1.2; }.intro__copy { margin-top:6px; color:#667085; font-size:15px; }
.notice,.form,.feedback { margin-top:14px; padding:16px; border-radius:15px; }.notice { color:#6f4a00; background:#fff8e7; border:1px solid #f1dfae; font-size:14px; line-height:1.45; }.form { background:#fff; border:1px solid #dfe4ea; }
.label { display:block; margin-top:18px; color:#475467; font-size:14px; font-weight:700; letter-spacing:0; }.label:first-child { margin-top:0; }.input,input { width:100%; min-height:46px; margin-top:7px; padding:12px 13px; color:#14213d; background:#f7f9fb; border:1px solid #dfe4ea; border-radius:11px; font-size:15px; }
.split { display:grid; grid-template-columns:1fr 1fr; gap:10px; }.preview { display:block; margin-top:14px; color:#667085; font-size:13px; }.hint { display:block; margin-top:6px; color:#667085; font-size:13px; line-height:1.45; }.save { display:flex; align-items:center; justify-content:center; width:100%; min-height:48px; margin:20px 0 0; color:#fff; background:#2563eb; border-radius:12px; font-size:15px; font-weight:700; line-height:1.2; }.feedback { display:block; color:#126b57; background:#edf8f4; border:1px solid #cbe9df; font-size:14px; }.feedback--error { color:#8a302b; background:#fff0ee; border-color:#f4cbc6; }.goto { display:block; width:100%; min-height:44px; margin-top:10px; color:#1e56b3; background:#eef4ff; border-radius:10px; font-size:14px; font-weight:700; }
@media(max-width:360px){.split{grid-template-columns:1fr}} @media(min-width:680px){.content{padding:28px 40px 48px}}
</style>

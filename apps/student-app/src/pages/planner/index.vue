<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { PlannerOccurrence, PlannerViewMode, PrototypeActor } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { consumePendingPlannerFocusDate, formatPlannerDeadline, formatPlannerTime, todayLocalIso } from '../../api/planner'
import { buildSignInUrl } from '../auth/login.vue'
import { locale, t, tFeedback, tPlannerType } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const selectedDate = ref(personaAvailable ? '2026-10-27' : todayLocalIso())
const mode = ref<PlannerViewMode>('Day')
const items = ref<PlannerOccurrence[]>([])
const loading = ref(true)
const error = ref('')
const errorTitle = ref('')
const needsSignIn = ref(false)
const feedback = ref('')
const labOpen = ref(false)
const todayAnchor = computed(() => (personaAvailable ? '2026-10-27' : todayLocalIso()))
const isTodaySelected = computed(() => selectedDate.value === todayAnchor.value)

function weekdayShort(isoDate: string): string {
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return ''
  const dayIndex = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay()
  const zh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return locale.value === 'zh-CN' ? zh[dayIndex] : en[dayIndex]
}

const rangeLabel = computed(() => {
  if (mode.value === 'Day') {
    const wd = weekdayShort(selectedDate.value)
    return wd ? `${selectedDate.value} · ${wd}` : selectedDate.value
  }
  return t('planner.weekContaining', { date: selectedDate.value })
})

const groupedWeekDays = computed(() => {
  const map = new Map<string, PlannerOccurrence[]>()
  for (const item of items.value) {
    const list = map.get(item.actualDate) ?? []
    list.push(item)
    map.set(item.actualDate, list)
  }
  return Array.from(map.entries()).map(([date, rows]) => ({
    date,
    weekday: weekdayShort(date),
    isToday: date === todayAnchor.value,
    rows,
  }))
})

/** The codes the backend uses when it cannot serve the request itself. */
const SERVER_CODES = new Set([
  'SERVICE_UNAVAILABLE',
  'PLANNER_CONFIG_MISSING',
  'DATABASE_UNAVAILABLE',
  'INTERNAL_ERROR',
])

onLoad((options) => {
  if (typeof options?.date === 'string') selectedDate.value = options.date
})
onShow(initialize)

async function initialize() {
  const focusDate = consumePendingPlannerFocusDate()
  if (focusDate) selectedDate.value = focusDate
  if (personaAvailable) {
    const [available, current] = await Promise.all([
      api.listPrototypeActors(),
      api.getPrototypeActor(),
    ])
    actors.value = available.filter((actor) =>
      [
        'visitor',
        'student-alex',
        'student-incomplete',
        'captain-alpha',
        'alpha-successor',
        'admin-reviewer',
      ].includes(actor.id),
    )
    actorId.value = current.id
  } else {
    // A session that cannot be restored must not leave the screen spinning.
    try {
      const user = await api.restoreSession()
      needsSignIn.value = user === null
      if (!user) {
        items.value = []
        error.value = ''
        loading.value = false
        return
      }
    } catch (failure) {
      const panel = toStatePanel(failure)
      errorTitle.value = panel.title
      error.value = panel.message
      items.value = []
      loading.value = false
      return
    }
  }
  await load()
}

async function selectActor(id: string) {
  const result = await api.selectPrototypeActor(id)
  if (result.ok) actorId.value = id
  feedback.value = ''
  await load()
}

async function load() {
  loading.value = true
  error.value = ''
  const result = await api.getPlannerView(selectedDate.value, mode.value)
  items.value = result.ok && result.data ? result.data.occurrences : []
  if (!result.ok) {
    if (!personaAvailable && result.code === 'UNAUTHENTICATED') {
      needsSignIn.value = true
    } else if (!personaAvailable && result.code === 'FORBIDDEN') {
      errorTitle.value = t('error.403')
      error.value = tFeedback(result.message, result.code)
    } else if (!personaAvailable && SERVER_CODES.has(result.code)) {
      errorTitle.value = t('error.503')
      error.value = tFeedback(result.message, result.code)
    } else {
      errorTitle.value = t('planner.deniedTitle')
      error.value = tFeedback(result.message, result.code)
    }
  }
  loading.value = false
}

function chooseMode(value: PlannerViewMode) {
  mode.value = value
  void load()
}
function chooseDate(event: { detail: { value: string } }) {
  selectedDate.value = event.detail.value
  void load()
}
function shift(days: number) {
  selectedDate.value = addDays(selectedDate.value, days)
  void load()
}
function addDays(value: string, days: number) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}
function jumpToToday() {
  selectedDate.value = todayAnchor.value
  void load()
}
function signIn() {
  uni.navigateTo({ url: buildSignInUrl('/pages/planner/index') })
}
function openCourse() {
  uni.navigateTo({ url: `/pages/planner/course?date=${selectedDate.value}` })
}
function openItem(type: 'TimedPlan' | 'Todo') {
  uni.navigateTo({ url: `/pages/planner/item?date=${selectedDate.value}&type=${type}` })
}
function openOccurrence(id: string) {
  uni.navigateTo({ url: `/pages/planner/occurrence?id=${encodeURIComponent(id)}` })
}
async function toggle(item: PlannerOccurrence) {
  const result = await api.togglePlannerTodo(item.id, !item.completed)
  feedback.value = tFeedback(result.message, result.code)
  await load()
}
function typeLabel(type: PlannerOccurrence['type']) {
  return tPlannerType(type)
}
function timeLabel(item: PlannerOccurrence) {
  if (item.startTime) return formatPlannerTime(item.startTime)
  if (item.deadline) {
    const shortDate = formatPlannerDeadline(item.deadline)
    return t('planner.due', { date: shortDate.length === 10 ? shortDate.slice(5) : shortDate })
  }
  return t('planner.anytime')
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader :demo="personaAvailable" :eyebrow="t('planner.eyebrow')" :title="t('planner.title')" @demo="labOpen = true" />
    <view class="content">
      <view class="planner-head"><view><text class="planner-head__title">{{ mode === 'Week' ? t('planner.weekHeadTitle') : t('planner.headTitle') }}</text><text class="planner-head__copy">{{ t('planner.headCopy') }}</text></view><text class="privacy-mark">{{ t('planner.privateBadge') }}</text></view>
      <view v-if="!needsSignIn" class="toolbar">
        <view class="mode"><button :class="{ active: mode === 'Day' }" @click="chooseMode('Day')">{{ t('planner.day') }}</button><button :class="{ active: mode === 'Week' }" @click="chooseMode('Week')">{{ t('planner.week') }}</button></view>
        <view class="date-row" :class="{ 'date-row--today': !isTodaySelected }">
          <button :aria-label="t('planner.prevDate')" @click="shift(mode === 'Day' ? -1 : -7)">‹</button>
          <picker mode="date" :value="selectedDate" @change="chooseDate"><view class="date">{{ rangeLabel }}</view></picker>
          <button :aria-label="t('planner.nextDate')" @click="shift(mode === 'Day' ? 1 : 7)">›</button>
          <button v-if="!isTodaySelected" class="today-btn" @click="jumpToToday">{{ t('planner.today') }}</button>
        </view>
      </view>

      <StatePanel v-if="loading" :title="t('planner.loadingTitle')" :message="t('planner.loadingMsg')" />
      <StatePanel v-else-if="needsSignIn" :title="t('planner.signInTitle')" :message="t('planner.signInMsg')" :action-label="t('common.signIn')" @action="signIn" />
      <StatePanel v-else-if="error" :title="errorTitle || t('planner.deniedTitle')" :message="error" />
      <StatePanel v-else-if="items.length === 0" :title="t('planner.emptyTitle')" :message="t('planner.emptyMsg')" />
      <view v-else-if="mode === 'Week'" class="week-groups">
        <view v-for="group in groupedWeekDays" :key="group.date" class="week-group">
          <view class="week-group__head">
            <text class="week-group__date">{{ group.weekday ? `${group.weekday} · ${group.date}` : group.date }}</text>
            <text v-if="group.isToday" class="week-group__today">{{ t('planner.todayBadge') }}</text>
          </view>
          <view class="timeline timeline--grouped">
            <view v-for="item in group.rows" :key="item.id" class="entry" :class="item.type.toLowerCase()" @click="openOccurrence(item.id)"><text class="entry__time">{{ timeLabel(item) }}</text><view class="entry__body"><view class="entry__rail"><text class="entry__type">{{ typeLabel(item.type) }}</text><text v-if="personaAvailable || item.occurrenceCount > 1" class="series">{{ item.occurrenceNumber }}/{{ item.occurrenceCount }}</text></view><text class="entry__title" :class="{ done: item.completed }">{{ item.title }}</text><text class="entry__meta"><template v-if="item.startTime">{{ formatPlannerTime(item.startTime) }}–{{ formatPlannerTime(item.endTime) }}</template><template v-else>{{ item.actualDate }}</template><template v-if="item.room"> · {{ item.room }}</template></text></view><button v-if="item.type === 'Todo'" class="complete" @click.stop="toggle(item)">{{ item.completed ? t('planner.undo') : t('planner.complete') }}</button></view>
          </view>
        </view>
      </view>
      <view v-else class="timeline"><view v-for="item in items" :key="item.id" class="entry" :class="item.type.toLowerCase()" @click="openOccurrence(item.id)"><text class="entry__time">{{ timeLabel(item) }}</text><view class="entry__body"><view class="entry__rail"><text class="entry__type">{{ typeLabel(item.type) }}</text><text v-if="personaAvailable || item.occurrenceCount > 1" class="series">{{ item.occurrenceNumber }}/{{ item.occurrenceCount }}</text></view><text class="entry__title" :class="{ done: item.completed }">{{ item.title }}</text><text class="entry__meta">{{ item.actualDate }}<template v-if="item.startTime"> · {{ t('planner.until', { time: formatPlannerTime(item.endTime) }) }}</template><template v-if="item.room"> · {{ item.room }}</template></text></view><button v-if="item.type === 'Todo'" class="complete" @click.stop="toggle(item)">{{ item.completed ? t('planner.undo') : t('planner.complete') }}</button></view></view>

      <view v-if="!needsSignIn" class="add-grid"><button class="course" @click="openCourse"><text>+</text> {{ t('planner.addCourse') }}</button><button class="plan" @click="openItem('TimedPlan')"><text>+</text> {{ t('planner.addTimedPlan') }}</button><button class="todo" @click="openItem('Todo')"><text>+</text> {{ t('planner.addTodo') }}</button></view>
      <text v-if="feedback" class="feedback">{{ feedback }}</text>
    </view>
    <PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false" />
    <CsBottomNav active="Planner" />
  </view>
</template>

<style scoped>
.content { max-width: 900px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(132px + constant(safe-area-inset-bottom)); padding-bottom: calc(132px + env(safe-area-inset-bottom)); }
.planner-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.planner-head__title, .planner-head__copy, .entry__time, .entry__type, .entry__title, .entry__meta, .feedback { display: block; }
.planner-head__title { color: var(--m3-on-surface); font-size: 28px; font-weight: 850; line-height: 1.18; letter-spacing: -0.025em; }
.planner-head__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.45; }
.privacy-mark { flex: 0 0 auto; padding: 6px 12px; color: var(--m3-on-success-container); background: var(--m3-success-container); border: 1px solid var(--m3-success-border); border-radius: 999px; font-size: 12px; font-weight: 800; }
.toolbar {
  margin-top: 18px;
  padding: 10px;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-radius: var(--m3-radius-lg);
  box-shadow: var(--m3-shadow-soft);
}
.mode { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 4px; background: var(--m3-surface-container); border-radius: 999px; }
.mode button { min-height: 44px; margin: 0; color: var(--m3-on-surface-variant); background: transparent; border-radius: 999px; font-size: 14px; font-weight: 750; }
.mode button.active { color: var(--m3-on-primary); background: var(--m3-primary); font-weight: 800; box-shadow: 0 4px 12px var(--m3-focus-ring); }
.date-row { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; gap: 8px; margin-top: 10px; }
.date-row--today { grid-template-columns: 44px 1fr 44px auto; }
.date-row button { min-height: 44px; margin: 0; color: var(--m3-on-surface); background: var(--m3-surface-container); border-radius: 999px; font-size: 20px; font-weight: 700; }
.date-row .today-btn { padding: 0 14px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); font-size: 13px; font-weight: 800; }
.date-row button:active { border-radius: 14px; }
.date { min-height: 44px; padding: 11px 10px; text-align: center; color: var(--m3-on-surface); background: var(--m3-surface-container); border-radius: 999px; font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
/* M3 Expressive Grouped Week Sections & Timeline */
.week-groups { display: flex; flex-direction: column; gap: 16px; margin-top: 16px; }
.week-group__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 4px 6px; }
.week-group__date { color: var(--m3-on-surface); font-size: 14px; font-weight: 850; font-variant-numeric: tabular-nums; }
.week-group__today { padding: 3px 10px; color: var(--m3-on-tertiary-container); background: var(--m3-tertiary-container); border-radius: 999px; font-size: 11px; font-weight: 850; }
.timeline { display: grid; gap: 6px; margin-top: 16px; }
.timeline--grouped { margin-top: 0; }
.entry {
  position: relative;
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 16px 16px 16px 14px;
  text-align: left;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-left: 6px solid var(--m3-primary);
  border-radius: 14px;
  box-shadow: var(--m3-shadow-soft);
  transition: transform var(--m3-dur-spatial) var(--m3-spring-spatial), border-radius var(--m3-dur-spatial) var(--m3-spring-spatial);
}
.entry:first-child { border-radius: 24px 24px 14px 14px; }
.entry:last-child { border-radius: 14px 14px 24px 24px; }
.entry:only-child { border-radius: 24px; }
.entry:active { transform: scale(0.98); border-radius: 20px; }
.entry.timedplan { border-left-color: var(--m3-plan-accent); }
.entry.todo { border-left-color: var(--m3-warning); }
.entry__time {
  align-self: start;
  margin-top: 16px;
  padding: 4px 6px;
  text-align: center;
  color: var(--m3-on-secondary-container);
  background: var(--m3-secondary-container);
  border-radius: 10px;
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.entry__body { min-width: 0; }
.entry__rail { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.entry__type { color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
.entry__title { margin-top: 4px; color: var(--m3-on-surface); font-size: 18px; font-weight: 800; line-height: 1.3; letter-spacing: -0.015em; }
.entry__title.done { color: var(--m3-on-surface-subtle); text-decoration: line-through; }
.entry__meta { margin-top: 4px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.series { padding: 2px 8px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; font-size: 11px; font-weight: 800; }
.complete { min-height: 44px; margin: 0; padding: 0 14px; color: var(--m3-on-success-container); background: var(--m3-success-container); border-radius: 999px; font-size: 12px; font-weight: 800; }
.complete:active { border-radius: 14px; }
/* Expressive Tonal Action Grid */
.add-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 16px; }
.add-grid button { min-height: 50px; margin: 0; padding: 0 10px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; font-size: 13px; font-weight: 800; }
.add-grid button:active { border-radius: 16px; }
.add-grid button text { font-size: 18px; margin-right: 2px; }
.add-grid .todo { color: var(--m3-on-warning-container); background: var(--m3-warning-container); }
.add-grid .plan { color: var(--m3-on-plan-container); background: var(--m3-plan-container); }
.feedback { margin-top: 10px; padding: 10px 14px; color: var(--m3-on-surface-variant); background: var(--m3-surface-container); border-radius: 14px; font-size: 13px; line-height: 1.45; }
@media (min-width: 680px) { .content { padding: 28px 40px 142px; padding-bottom: calc(142px + env(safe-area-inset-bottom)); } }
@media (max-width: 380px) { .entry { grid-template-columns: 56px minmax(0, 1fr); gap: 9px; } .complete { grid-column: 2; justify-self: start; } .entry__time { font-size: 11px; } .add-grid { grid-template-columns: 1fr; } .planner-head { display: block; } .privacy-mark { display: inline-block; margin-top: 10px; } }
</style>

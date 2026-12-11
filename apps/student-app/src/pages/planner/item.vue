<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { PlannerItemType } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { todayLocalIso } from '../../api/planner'
import { t, tFeedback } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const type = ref<Extract<PlannerItemType, 'TimedPlan' | 'Todo'>>('TimedPlan')
const title = ref('')
const description = ref('')
const assignedDate = ref(personaAvailable ? '2026-10-27' : todayLocalIso())
const startTime = ref('10:00')
const endTime = ref('11:00')
const deadline = ref('')
const repeatIndex = ref(0)
const feedback = ref('')
const feedbackError = ref(false)
const saving = ref(false)
const repeats = Array.from({ length: 12 }, (_, index) => index + 1)
const heading = computed(() => (type.value === 'TimedPlan' ? t('plannerItem.timedPlan') : t('plannerItem.todo')))

onLoad((options) => {
  if (options?.type === 'Todo') type.value = 'Todo'
  if (typeof options?.date === 'string') assignedDate.value = options.date
})

function pickType(next: 'TimedPlan' | 'Todo') {
  type.value = next
  feedback.value = ''
  feedbackError.value = false
}
function pickDate(event: { detail: { value: string } }) {
  assignedDate.value = event.detail.value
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
function pickRepeat(event: { detail: { value: string } }) {
  repeatIndex.value = Number(event.detail.value)
}
function cancel() {
  uni.navigateBack()
}
async function save() {
  if (saving.value) return
  saving.value = true
  feedback.value = ''
  feedbackError.value = false
  try {
    const result = await api.createPlannerItem({
      type: type.value,
      title: title.value,
      description: type.value === 'Todo' || personaAvailable ? description.value : undefined,
      assignedDate: assignedDate.value,
      startTime: type.value === 'TimedPlan' ? startTime.value : undefined,
      endTime: type.value === 'TimedPlan' ? endTime.value : undefined,
      deadline: type.value === 'Todo' && deadline.value ? deadline.value : undefined,
      repeatCount: repeats[repeatIndex.value],
    })
    feedback.value = tFeedback(result.message, result.code)
    feedbackError.value = !result.ok
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :eyebrow="t('course.eyebrow')" :title="heading" />
    <view class="content">
      <view class="intro"><text class="intro__title">{{ type === 'TimedPlan' ? t('plannerItem.timedIntroTitle') : t('plannerItem.todoIntroTitle') }}</text><text class="intro__copy">{{ type === 'TimedPlan' ? t('plannerItem.timedIntroCopy') : t('plannerItem.todoIntroCopy') }}</text></view>
      <view class="type-switch"><button :class="{ active: type === 'TimedPlan' }" @click="pickType('TimedPlan')">{{ t('plannerItem.timedPlan') }}</button><button :class="{ active: type === 'Todo' }" @click="pickType('Todo')">{{ t('plannerItem.todo') }}</button></view>
      <view class="notice">{{ t('plannerItem.notice') }}</view>
      <view class="form">
        <text class="label">{{ t('plannerItem.title') }}</text><input v-model="title" :placeholder="t('plannerItem.titlePlaceholder')" />
        <template v-if="personaAvailable || type === 'Todo'"><text class="label">{{ t('plannerItem.description') }}</text><textarea v-model="description" :placeholder="t('plannerItem.descriptionPlaceholder')" /></template>
        <text class="label">{{ t('plannerItem.assignedDate') }}</text><picker mode="date" :value="assignedDate" @change="pickDate"><view class="input">{{ assignedDate }}</view></picker>
        <template v-if="type === 'TimedPlan'"><view class="split"><view><text class="label">{{ t('plannerItem.startTime') }}</text><picker mode="time" :value="startTime" @change="pickStartTime"><view class="input">{{ startTime }}</view></picker></view><view><text class="label">{{ t('plannerItem.endTime') }}</text><picker mode="time" :value="endTime" @change="pickEndTime"><view class="input">{{ endTime }}</view></picker></view></view></template>
        <template v-else>
          <text class="label">{{ t('plannerItem.deadline') }}</text>
          <picker mode="date" :value="deadline || assignedDate" @change="pickDeadline"><view class="input">{{ deadline || t('plannerItem.noDeadline') }}</view></picker>
          <button v-if="deadline" class="clear-deadline" @click="deadline = ''">{{ t('plannerItem.clearDeadline') }}</button>
          <text class="hint">{{ t('plannerItem.deadlineHint') }}</text>
        </template>
        <text class="label">{{ t('plannerItem.weeklyRepeat') }}</text><picker :range="repeats" :value="repeatIndex" @change="pickRepeat"><view class="input">{{ t('plannerItem.occurrences', { count: repeats[repeatIndex] }) }}</view></picker>
        <view class="actions"><button class="cancel" @click="cancel">{{ t('common.cancel') }}</button><button class="save" :disabled="saving" @click="save">{{ saving ? t('common.saving') : (type === 'TimedPlan' ? t('plannerItem.saveTimedPlan') : t('plannerItem.saveTodo')) }}</button></view>
      </view>
      <text v-if="feedback" class="feedback" :class="{ 'feedback--error': feedbackError }">{{ feedback }}</text>
    </view>
  </view>
</template>

<style scoped>
.content { max-width:820px; margin:0 auto; padding:20px 16px 40px; }.intro__title,.intro__copy { display:block; }.intro__title { color:var(--m3-on-surface); font-size:26px; font-weight:780; line-height:1.2; }.intro__copy { margin-top:6px; color:var(--m3-on-surface-variant); font-size:15px; line-height:1.5; }.type-switch { display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:18px; padding:5px; background:var(--m3-surface-container); border-radius:13px; }.type-switch button { min-height:44px; margin:0; color:var(--m3-on-surface-variant); background:transparent; border-radius:9px; font-size:14px; font-weight:700; }.type-switch button.active { color:var(--m3-on-surface); background: var(--m3-surface-container-low); box-shadow:0 1px 3px var(--m3-scrim); }.notice,.form,.feedback { margin-top:14px; padding:16px; border-radius: 24px; }.notice { color:var(--m3-on-success-container); background:var(--m3-success-container); border:1px solid var(--m3-success-border); font-size:14px; line-height:1.45; }.form { background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.label,.hint { display:block; }.label { margin-top:18px; color:var(--m3-on-surface-soft); font-size:14px; font-weight:700; letter-spacing:0; }.label:first-child { margin-top:0; }.input,input,textarea { width:100%; min-height:46px; margin-top:7px; padding:12px 13px; color:var(--m3-on-surface); background:var(--m3-surface-container); border:1px solid var(--m3-outline-variant); border-radius: 16px; font-size:15px; }.textarea { height:105px; }.split { display:grid; grid-template-columns:1fr 1fr; gap:10px; }.clear-deadline { min-height:40px; margin:8px 0 0; padding:0 12px; color:var(--m3-on-surface-soft); background:var(--m3-surface-container); border-radius:9px; font-size:13px; font-weight:700; }.hint { margin-top:6px; color:var(--m3-on-surface-variant); font-size:13px; }.actions { display:grid; grid-template-columns:1fr 2fr; gap:8px; margin-top:20px; }.actions button { min-height:48px; margin:0; border-radius: 16px; font-size:14px; font-weight:700; }.cancel { color:var(--m3-on-surface-soft); background:var(--m3-surface-container); }.save { color: var(--m3-on-primary); background:var(--m3-primary); }.feedback { display:block; color:var(--m3-on-success-container); background:var(--m3-success-container); border:1px solid var(--m3-success-border); font-size:14px; }.feedback--error { color:var(--m3-on-danger-container); background:var(--m3-danger-container); border-color:var(--m3-danger-border); } @media(max-width:360px){.split{grid-template-columns:1fr}} @media(min-width:680px){.content{padding:28px 40px 48px}}
/* Retained from the removed legacy block: not duplicated by the rules above. */
textarea { height: 145rpx; }
.actions button { padding: 20rpx; }
</style>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { CompetitionSummary, PrototypeActor } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { t, tFeedback } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const competitions = ref<CompetitionSummary[]>([])
const competitionIndex = ref(0)
const name = ref('')
const summary = ref('')
const capacity = ref(4)
const requiredSkills = ref<string[]>(['Python'])
const submitRecruitment = ref(false)
const feedback = ref('')
const createdTeamId = ref('')
const saving = ref(false)
const competitionMaximum = ref(4)
const labOpen = ref(false)

/** The Mock catalogue the prototype shipped with; API mode replaces it. */
const skillOptions = ref(['Python', 'Java', 'Vue', 'Research', 'CAD', 'Product Design', 'Data Visualization', 'Mathematical Modeling'])
const selectedCompetition = computed(() => competitions.value[competitionIndex.value])
const capacityOptions = computed(() => {
  return Array.from({ length: competitionMaximum.value }, (_, index) => index + 1)
})

onShow(initialize)
async function initialize() {
  try {
    if (personaAvailable) {
      const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()])
      actors.value = available.filter((actor) => ['visitor', 'student-alex', 'student-incomplete'].includes(actor.id))
      actorId.value = current.id
    }
    await loadSkillCatalog()
    const competitionItems = await api.listCompetitions()
    competitions.value = competitionItems
    if (competitionItems[0]) competitionMaximum.value = (await api.getCompetition(competitionItems[0].id)).maximumTeamSize
  } catch (error) {
    feedback.value = error instanceof Error ? tFeedback(error.message) : t('teamCreate.loadFailed')
  }
}

/**
 * The team endpoints accept the skill ids of the administrator catalogue, so
 * the offered tags come from the server rather than from a hard-coded list.
 * Mock mode keeps the catalogue the prototype shipped with.
 */
async function loadSkillCatalog() {
  if (personaAvailable) return
  const catalog = await api.listSkills()
  skillOptions.value = catalog.map((skill) => skill.name)
  requiredSkills.value = requiredSkills.value.filter((skill) => skillOptions.value.includes(skill))
}
async function selectActor(id: string) { const result = await api.selectPrototypeActor(id); if (result.ok) actorId.value = id; feedback.value = ''; createdTeamId.value = '' }
async function selectCompetition(event: { detail: { value: string } }) { competitionIndex.value = Number(event.detail.value); const selected = selectedCompetition.value; if (selected) competitionMaximum.value = (await api.getCompetition(selected.id)).maximumTeamSize; capacity.value = capacityOptions.value[capacityOptions.value.length - 1] }
function selectCapacity(event: { detail: { value: string } }) { capacity.value = capacityOptions.value[Number(event.detail.value)] }
function selectRecruitment(event: Event) { submitRecruitment.value = (event as Event & { detail: { value: boolean } }).detail.value }
function toggleSkill(skill: string) { requiredSkills.value = requiredSkills.value.includes(skill) ? requiredSkills.value.filter((item) => item !== skill) : [...requiredSkills.value, skill] }
async function createTeam() {
  if (!selectedCompetition.value || saving.value) return
  saving.value = true
  const result = await api.createTeam({ competitionId: selectedCompetition.value.id, name: name.value, summary: summary.value, capacity: capacity.value, requiredSkills: requiredSkills.value, submitRecruitment: submitRecruitment.value })
  feedback.value = tFeedback(result.message, result.code)
  createdTeamId.value = result.ok ? result.data?.id || '' : ''
  saving.value = false
}
function openMyTeams() { uni.redirectTo({ url: '/pages/teams/index' }) }
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :demo="personaAvailable" :eyebrow="t('teamCreate.eyebrow')" :title="t('teamCreate.title')" @demo="labOpen = true" />
    <view class="content">
      <view class="intro"><text class="intro__title">{{ t('teamCreate.introTitle') }}</text><text class="intro__copy">{{ t('teamCreate.introCopy') }}</text></view>
      <view class="notice"><text class="notice__title">{{ t('teamCreate.noticeTitle') }}</text><text class="notice__copy">{{ t('teamCreate.noticeCopy') }}</text></view>
      <view class="form-card">
        <text class="form-heading">{{ t('teamCreate.formHeading') }}</text><text class="label">{{ t('teamCreate.competition') }}</text><picker :range="competitions" range-key="title" :value="competitionIndex" @change="selectCompetition"><view class="picker-value">{{ selectedCompetition?.title || t('teamCreate.chooseCompetition') }}<text>⌄</text></view></picker>
        <text v-if="selectedCompetition" class="hint">{{ t('teamCreate.registrationLabel', { state: selectedCompetition.deadlineStatus === 'BeforeDeadline' ? t('teamCreate.open') : t('teamCreate.closed') }) }}</text>
        <text class="label field">{{ t('teamCreate.name') }}</text><input v-model="name" class="input" maxlength="60" :placeholder="t('teamCreate.namePlaceholder')" />
        <text class="label field">{{ t('teamCreate.summary') }}</text><textarea v-model="summary" class="textarea" maxlength="300" :placeholder="t('teamCreate.summaryPlaceholder')" />
        <text class="label field">{{ t('teamCreate.capacity') }}</text><picker :range="capacityOptions" :value="capacityOptions.indexOf(capacity)" @change="selectCapacity"><view class="picker-value">{{ t('teamCreate.people', { count: capacity }) }} <text>⌄</text></view></picker><text class="hint">{{ t('teamCreate.capacityHint', { limit: capacityOptions.length }) }}</text>
        <text class="label field">{{ t('teamCreate.skills') }}</text><view class="skills"><button v-for="skill in skillOptions" :key="skill" :class="{ active: requiredSkills.includes(skill) }" @click="toggleSkill(skill)">{{ skill }}</button></view>
        <view class="submission"><view><text class="submission__title">{{ t('teamCreate.submitRecTitle') }}</text><text class="submission__copy">{{ t('teamCreate.submitRecCopy') }}</text></view><switch :checked="submitRecruitment" color="#245ac8" @change="selectRecruitment" /></view>
        <button class="primary" :disabled="saving" @click="createTeam">{{ saving ? t('teamCreate.creating') : t('teamCreate.submit') }}</button>
      </view>
      <view v-if="feedback" class="feedback" :class="{ success: createdTeamId }"><text>{{ feedback }}</text><button v-if="createdTeamId" class="view-teams" @click="openMyTeams">{{ t('teamCreate.viewMyTeams') }}</button></view>
    </view><PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false" /><CsBottomNav active="Teams" /></view>
</template>

<style scoped>
.content { max-width: 820px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.intro__title,.intro__copy,.notice__title,.notice__copy,.form-heading,.label,.hint,.submission__title,.submission__copy { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 26px; font-weight: 780; line-height: 1.2; }
.intro__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.notice { margin-top: 18px; padding: 14px 16px; color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); border-radius: 20px; }
.notice__title { font-size: 15px; font-weight: 750; }.notice__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.form-card { margin-top: 14px; padding: 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.form-heading { margin-bottom: 16px; color: var(--m3-on-surface); font-size: 20px; font-weight: 750; }.label { color: var(--m3-on-surface-soft); font-size: 14px; font-weight: 700; }.field { margin-top: 20px; }
.picker-value,.input,.textarea { width: 100%; min-height: 46px; margin-top: 7px; padding: 12px 13px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; font-size: 15px; }
.picker-value { display: flex; align-items: center; justify-content: space-between; }.textarea { height: 112px; line-height: 1.5; }.hint { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.skills { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 9px; }.skills button { min-height: 40px; margin: 0; padding: 0 11px; color: var(--m3-on-surface-soft); background: var(--m3-surface-container); border: 1px solid transparent; border-radius: 9px; font-size: 13px; }.skills button.active { color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-color: var(--m3-primary-border); font-weight: 700; }
.submission { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 22px; padding: 15px; background: var(--m3-primary-container); border-radius: 13px; }.submission__title { font-size: 15px; font-weight: 750; }.submission__copy { margin-top: 3px; color: var(--m3-on-surface-soft); font-size: 13px; line-height: 1.4; }
.primary { width: 100%; min-height: 48px; margin: 20px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 700; }.feedback { margin-top: 14px; padding: 15px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; font-size: 14px; line-height: 1.5; }.feedback.success { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }.feedback button { min-height: 44px; margin: 12px 0 0; padding: 0 14px; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 10px; font-size: 14px; font-weight: 700; }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}}
/* Retained from the removed legacy block: not duplicated by the rules above. */
.label { letter-spacing: 1.4rpx; }
.skills button { line-height: 1.1; }
.primary { padding: 22rpx; }
</style>

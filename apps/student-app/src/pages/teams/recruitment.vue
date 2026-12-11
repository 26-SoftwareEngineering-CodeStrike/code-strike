<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { PrototypeActor, RecruitmentManagementView } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { t, tFeedback, tStatus } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const teamId = ref('team-alpha')
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const model = ref<RecruitmentManagementView | null>(null)
const draftName = ref('')
const draftSummary = ref('')
const draftCapacity = ref(4)
const draftSkills = ref<string[]>([])
const loading = ref(true)
const errorMessage = ref('')
const feedback = ref('')
const labOpen = ref(false)
/** The Mock catalogue the prototype shipped with; API mode replaces it. */
const skillOptions = ref(['Python', 'Java', 'Vue', 'Research', 'CAD', 'Product Design', 'Data Visualization', 'Mathematical Modeling'])
const capacityOptions = computed(() => model.value ? Array.from({ length: model.value.competitionMaximumTeamSize - model.value.memberCount + 1 }, (_, index) => model.value!.memberCount + index) : [])

onLoad((options) => { if (typeof options?.id === 'string' && options.id) teamId.value = options.id })
onShow(initialize)
async function initialize() {
  if (personaAvailable) {
    const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()])
    actors.value = available.filter((actor) => ['visitor', 'student-alex', 'captain-alpha', 'captain-delta', 'alpha-successor', 'former-captain-alpha'].includes(actor.id))
    actorId.value = current.id
  } else {
    await loadSkillCatalog()
  }
  await loadManagement()
}

/**
 * The revision endpoint accepts the skill ids of the administrator catalogue,
 * so the offered tags come from the server rather than from a fixed list.
 * Mock mode keeps the catalogue the prototype shipped with.
 */
async function loadSkillCatalog() {
  if (personaAvailable) return
  const catalog = await api.listSkills()
  skillOptions.value = catalog.map((skill) => skill.name)
  draftSkills.value = draftSkills.value.filter((skill) => skillOptions.value.includes(skill))
}
async function selectActor(id: string) { const result = await api.selectPrototypeActor(id); if (result.ok) actorId.value = id; feedback.value = ''; await loadManagement() }
async function loadManagement() {
  loading.value = true; errorMessage.value = ''
  const result = await api.getRecruitmentManagement(teamId.value)
  if (result.ok && result.data) { model.value = result.data; seedDraft(result.data) } else { model.value = null; errorMessage.value = tFeedback(result.message, result.code) }
  loading.value = false
}
function seedDraft(value: RecruitmentManagementView) {
  const source = value.draft || value.effective
  draftName.value = source.teamName; draftSummary.value = source.summary; draftCapacity.value = source.capacity; draftSkills.value = [...source.requiredSkills]
}
function toggleSkill(skill: string) { draftSkills.value = draftSkills.value.includes(skill) ? draftSkills.value.filter((item) => item !== skill) : [...draftSkills.value, skill] }
function selectCapacity(event: { detail: { value: string } }) { draftCapacity.value = capacityOptions.value[Number(event.detail.value)] }
async function changeSwitch(value: 'Open' | 'Closed') { const result = await api.setRecruitmentSwitch(teamId.value, value); feedback.value = tFeedback(result.message, result.code); if (result.ok && result.data) { model.value = result.data; seedDraft(result.data) } }
function submitRevision() {
  uni.showModal({ title: t('teamRec.modalTitle'), content: model.value?.publication === 'Published' ? t('teamRec.modalPublished') : t('teamRec.modalPrivate'), success: async (modal) => {
    if (!modal.confirm) return
    const result = await api.submitRecruitmentRevision(teamId.value, { teamName: draftName.value, summary: draftSummary.value, capacity: draftCapacity.value, requiredSkills: draftSkills.value })
    feedback.value = tFeedback(result.message, result.code); if (result.ok && result.data) { model.value = result.data; seedDraft(result.data) }
  } })
}
function openReview() { uni.navigateTo({ url: `/pages/prototype/recruitment-review?id=${teamId.value}` }) }
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :demo="personaAvailable" :eyebrow="t('teamRec.eyebrow')" :title="t('teamRec.title')" @demo="labOpen = true" />
    <view class="content">
      <text v-if="feedback" class="feedback">{{ feedback }}</text>
      <StatePanel v-if="loading" :title="t('teamRec.loadingTitle')" :message="t('teamRec.loadingMsg')" />
      <StatePanel v-else-if="errorMessage || !model" :title="t('teamRec.deniedTitle')" :message="errorMessage || t('teamRec.unavailable')" />
      <template v-else>
        <view class="state-card"><view class="badges"><StatusBadge :label="tStatus(model.publication, true)" :tone="model.publication === 'Published' ? 'positive' : model.publication === 'Rejected' || model.publication === 'Delisted' ? 'danger' : 'warning'" /><StatusBadge :label="t('teamRec.switchBadge', { state: tStatus(model.recruitmentSwitch, true) })" :tone="model.recruitmentSwitch === 'Open' ? 'positive' : 'warning'" /><StatusBadge :label="tStatus(model.lifecycle, true)" :tone="model.lifecycle === 'Active' ? 'positive' : 'danger'" /></view><text class="state-card__title">{{ model.competitionTitle }}</text><text class="state-card__copy">{{ t('teamRec.stateCopy', { count: model.memberCount, max: model.competitionMaximumTeamSize }) }}</text><view class="switch-actions"><button :class="{ active: model.recruitmentSwitch === 'Open' }" @click="changeSwitch('Open')">{{ t('teamRec.openApps') }}</button><button :class="{ active: model.recruitmentSwitch === 'Closed' }" @click="changeSwitch('Closed')">{{ t('teamRec.closeApps') }}</button></view></view>

        <view class="version-card effective"><text class="version-card__label">{{ t('teamRec.effectiveLabel') }}</text><text class="version-card__title">{{ model.effective.teamName }}</text><text class="version-card__copy">{{ model.effective.summary }}</text><text class="version-card__meta">{{ t('teamCreate.people', { count: model.effective.capacity }) }} · {{ model.effective.requiredSkills.join(', ') }}</text></view>
        <view v-if="model.draft" class="version-card draft"><text class="version-card__label">{{ t('teamRec.draftLabel') }}</text><text class="version-card__title">{{ model.draft.teamName }}</text><text class="version-card__copy">{{ model.draft.summary }}</text><text class="version-card__meta">{{ t('teamCreate.people', { count: model.draft.capacity }) }} · {{ model.draft.requiredSkills.join(', ') }}</text><text class="draft-note">{{ t('teamRec.draftNote') }}</text><button v-if="personaAvailable" class="review-link" @click="openReview">{{ t('teamRec.openDesignReview') }}</button></view>

        <view class="editor"><text class="editor__heading">{{ model.publication === 'Private' || model.publication === 'Rejected' ? t('teamRec.prepareSubmission') : t('teamRec.prepareRevision') }}</text><text class="label">{{ t('teamRec.teamName') }}</text><input v-model="draftName" class="input" maxlength="60" /><text class="label field">{{ t('teamRec.summary') }}</text><textarea v-model="draftSummary" class="textarea" maxlength="300" /><text class="label field">{{ t('teamRec.maxMembers') }}</text><picker :range="capacityOptions" :value="capacityOptions.indexOf(draftCapacity)" @change="selectCapacity"><view class="input picker">{{ t('teamCreate.people', { count: draftCapacity }) }} <text>⌄</text></view></picker><text class="hint">{{ t('teamRec.capacityHint', { min: model.memberCount, max: model.competitionMaximumTeamSize }) }}</text><text class="label field">{{ t('teamRec.requiredSkills') }}</text><view class="skills"><button v-for="skill in skillOptions" :key="skill" :class="{ active: draftSkills.includes(skill) }" @click="toggleSkill(skill)">{{ skill }}</button></view><button class="submit" :disabled="model.publication === 'Pending' || model.publication === 'Delisted'" @click="submitRevision">{{ model.publication === 'Pending' || model.publication === 'Delisted' ? t('teamRec.underReview') : t('teamRec.submitForReview') }}</button></view>
        <text class="disclaimer">{{ t('teamRec.disclaimer') }}</text>
      </template>
    </view><PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false" /><CsBottomNav active="Teams" /></view>
</template>

<style scoped>
.content { max-width: 880px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.feedback { display:block; margin:0 0 14px; padding:13px 15px; color:var(--m3-on-surface-soft); background:var(--m3-primary-container); border:1px solid var(--m3-primary-border); border-radius:12px; font-size:14px; }
.state-card,.version-card,.editor { margin-top:14px; padding:18px; border-radius: 24px; }.state-card,.editor { background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.badges,.skills { display:flex; flex-wrap:wrap; gap:7px; }.state-card__title,.state-card__copy,.version-card__label,.version-card__title,.version-card__copy,.version-card__meta,.draft-note,.editor__heading,.label,.hint,.disclaimer { display:block; }
.state-card__title { margin-top:15px; color:var(--m3-on-surface); font-size:20px; font-weight:750; }.state-card__copy { margin-top:5px; color:var(--m3-on-surface-variant); font-size:14px; line-height:1.5; }
.switch-actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:16px; }.switch-actions button { min-height:44px; margin:0; color:var(--m3-on-surface-soft); background:var(--m3-surface-container); border-radius:10px; font-size:14px; font-weight:700; }.switch-actions button.active { color: var(--m3-on-primary); background:var(--m3-primary); }
.version-card { color:var(--m3-on-surface-soft); background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.version-card.effective { border-left:4px solid var(--m3-on-success-container); }.version-card.draft { color:var(--m3-on-surface-soft); background:var(--m3-warning-container); border-color:var(--m3-warning-border); border-left:4px solid var(--m3-on-warning-container); box-shadow:none; -webkit-backdrop-filter:none; backdrop-filter:none; }.version-card__label,.draft .version-card__label { color:var(--m3-on-surface-variant); font-size:12px; font-weight:750; letter-spacing:.06em; }.version-card__title { margin-top:8px; color:var(--m3-on-surface); font-size:19px; font-weight:750; }.version-card__copy { margin-top:6px; color:var(--m3-on-surface-soft); font-size:15px; line-height:1.5; }.version-card__meta { margin-top:10px; color:var(--m3-on-surface-variant); font-size:13px; }.draft-note { margin-top:13px; padding:12px; color:var(--m3-on-warning-container); background:var(--m3-warning-container); border-radius:10px; font-size:13px; line-height:1.45; }.review-link { min-height:44px; margin:13px 0 0; padding:0 14px; color:var(--m3-on-primary-container); background:var(--m3-primary-container); border-radius:10px; font-size:14px; font-weight:700; }
.editor__heading { color:var(--m3-on-surface); font-size:20px; font-weight:750; }.label { margin-top:18px; color:var(--m3-on-surface-soft); font-size:14px; font-weight:700; letter-spacing:0; }.input,.textarea { width:100%; min-height:46px; margin-top:7px; padding:12px 13px; color:var(--m3-on-surface); background:var(--m3-surface-container); border:1px solid var(--m3-outline-variant); border-radius: 16px; font-size:15px; }.textarea { height:110px; }.picker { display:flex; align-items:center; justify-content:space-between; }.hint { margin-top:6px; color:var(--m3-on-surface-variant); font-size:13px; }.skills { margin-top:9px; }.skills button { min-height:40px; margin:0; padding:0 11px; color:var(--m3-on-surface-soft); background:var(--m3-surface-container); border-radius:9px; font-size:13px; }.skills button.active { color:var(--m3-on-primary-container); background:var(--m3-primary-container); font-weight:700; }.submit { width:100%; min-height:48px; margin:20px 0 0; color: var(--m3-on-primary); background:var(--m3-primary); border-radius: 999px; font-size:15px; font-weight:700; }.submit[disabled] { color:var(--m3-on-surface-subtle); background:var(--m3-outline-variant); }.disclaimer { margin-top:16px; color:var(--m3-on-surface-variant); font-size:13px; line-height:1.45; text-align:left; }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}.versions{grid-template-columns:1fr 1fr}}
/* Retained from the removed legacy block: not duplicated by the rules above. */
.switch-actions button { padding: 18rpx; }
.textarea { line-height: 1.5; }
.picker { display: flex; justify-content: space-between; }
.hint { line-height: 1.4; }
.skills button { line-height: 1.1; }
.submit { padding: 21rpx; }
</style>

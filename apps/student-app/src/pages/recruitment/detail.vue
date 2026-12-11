<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { PrototypeActor, RecruitmentDetail } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { t, tFeedback, type MessageKey } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const recruitmentId = ref('team-alpha')
const recruitment = ref<RecruitmentDetail | null>(null)
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const loading = ref(true)
const errorMessage = ref('')
const feedback = ref('')
const labOpen = ref(false)
const scenarios: { id: string; labelKey: MessageKey }[] = [
  { id: 'team-alpha', labelKey: 'recDetail.scenarioMatchedOpen' },
  { id: 'team-beta', labelKey: 'recDetail.scenarioUnmatchedOpen' },
  { id: 'team-gamma', labelKey: 'recDetail.scenarioFull' },
  { id: 'team-epsilon', labelKey: 'recDetail.scenarioManuallyClosed' },
  { id: 'team-archive', labelKey: 'recDetail.scenarioDeadlinePassed' },
]
const actionCopy = computed(() => { const item = recruitment.value; if (!item) return { label: t('recDetail.unavailableLabel'), reason: t('recDetail.unavailableReason') }; return { Open: { label: t('recDetail.applyLabel'), reason: item.matchStatus === 'NotMatched' ? t('recDetail.applyUnmatchedReason') : t('recDetail.applyMatchedReason') }, Full: { label: t('recDetail.fullLabel'), reason: t('recDetail.fullReason') }, ManuallyClosed: { label: t('recDetail.closedLabel'), reason: t('recDetail.closedReason') }, RegistrationClosed: { label: t('recDetail.regClosedLabel'), reason: t('recDetail.regClosedReason') }, Delisted: { label: t('recDetail.unavailableLabel'), reason: t('recDetail.delistedReason') } }[item.availability] })
const canTryApply = computed(() => recruitment.value?.availability === 'Open')

onLoad((options) => { if (typeof options?.id === 'string' && options.id) recruitmentId.value = options.id; initialize() })
onShow(() => { if (recruitment.value) loadRecruitment(recruitmentId.value) })
async function initialize() { if (personaAvailable) { const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()]); actors.value = available.filter((actor) => ['visitor', 'student-alex'].includes(actor.id)); actorId.value = current.id } await loadRecruitment(recruitmentId.value) }
async function loadRecruitment(id: string) { recruitmentId.value = id; loading.value = true; errorMessage.value = ''; feedback.value = ''; try { recruitment.value = await api.getRecruitment(id) } catch (error) { recruitment.value = null; errorMessage.value = error instanceof Error ? tFeedback(error.message) : t('recDetail.unableToLoad') } finally { loading.value = false } }
async function choosePersona(value: string) { const result = await api.selectPrototypeActor(value); if (result.ok) actorId.value = value }
async function handleApply() { if (!recruitment.value) return; if (!canTryApply.value) { uni.showModal({ title: actionCopy.value.label, content: actionCopy.value.reason, showCancel: false }); return } const result = await api.applyToTeam(recruitment.value.id); feedback.value = tFeedback(result.message, result.code); uni.showToast({ title: feedback.value, icon: 'none' }) }
const formatDate = (value: string) => value.slice(0, 10)
function goToCompetitions() { uni.reLaunch({ url: '/pages/index/index' }) }
function openApplications() { uni.navigateTo({ url: '/pages/applications/history' }) }
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :demo="personaAvailable" :eyebrow="t('recDetail.eyebrow')" :title="recruitment?.name || t('recDetail.defaultTitle')" @demo="labOpen = true" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('recDetail.loadingTitle')" :message="t('recDetail.loadingMsg')" />
      <StatePanel v-else-if="errorMessage || !recruitment" :title="t('recDetail.errorTitle')" :message="errorMessage || t('recDetail.notFound')" :action-label="t('recDetail.backToCompetitions')" @action="goToCompetitions" />
      <template v-else>
        <view class="hero">
          <view class="hero__rail"><StatusBadge :label="recruitment.availability === 'Open' ? t('recDetail.appsOpen') : actionCopy.label" :tone="recruitment.availability === 'Open' ? 'positive' : recruitment.availability === 'Full' ? 'danger' : 'warning'" /><text class="match">{{ recruitment.matchStatus === 'Matched' ? t('recDetail.skillsOverlap') : t('recDetail.noSkillOverlap') }}</text></view>
          <text class="competition">{{ recruitment.competitionTitle }}</text>
          <text class="team-name">{{ recruitment.name }}</text>
          <text class="summary">{{ recruitment.summary }}</text>
          <view class="capacity"><view class="capacity__row"><text>{{ t('recDetail.capacityLabel') }}</text><text>{{ recruitment.memberCount }} / {{ recruitment.capacity }}</text></view><view class="track"><view class="fill" :style="{ width: `${(recruitment.memberCount / recruitment.capacity) * 100}%` }" /></view><text class="note">{{ t('recDetail.captainIncluded') }}</text></view>
        </view>

        <view class="apply-panel"><text class="apply-panel__title">{{ t('recDetail.statusHeading') }}</text><text class="apply-panel__copy">{{ feedback || actionCopy.reason }}</text><button class="primary" :class="{ blocked: !canTryApply }" @click="handleApply">{{ actionCopy.label }}</button><button class="secondary" @click="openApplications">{{ t('recDetail.viewApplications') }}</button></view>

        <view class="details-panel">
          <view class="detail-row"><view><text class="label">{{ t('recDetail.captain') }}</text><text class="value">@{{ recruitment.captainUsername }}</text></view><text class="detail-row__note">{{ t('recDetail.captainNote') }}</text></view>
          <view class="detail-row"><view><text class="label">{{ t('recDetail.deadline') }}</text><text class="value">{{ formatDate(recruitment.competitionDeadline) }}</text></view><text class="detail-row__note">{{ t('recDetail.deadlineNote') }}</text></view>
          <view class="detail-row detail-row--skills"><view><text class="label">{{ t('recDetail.skillsNeeded') }}</text><view class="skill-list"><text v-for="skill in recruitment.requiredSkills" :key="skill" class="skill">{{ skill }}</text></view></view><text class="detail-row__note">{{ t('recDetail.skillsNote') }}</text></view>
        </view>
      </template>
    </view>
    <PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="choosePersona" @close="labOpen = false"><template #tools><view class="scenario-tools"><text class="scenario-tools__label">{{ t('recDetail.scenarioLabel') }}</text><scroll-view class="scenario-panel__scroll" scroll-x :show-scrollbar="false"><view class="scenario-panel__items"><button v-for="scenario in scenarios" :key="scenario.id" class="scenario-chip" :class="{ active: recruitment?.id === scenario.id }" @click="loadRecruitment(scenario.id)">{{ t(scenario.labelKey) }}</button></view></scroll-view></view></template></PersonaSwitcher>
    <CsBottomNav active="Competitions" />
  </view>
</template>

<style scoped>
.content { max-width: 860px; margin: 0 auto; padding: 18px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }.hero { padding: 20px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.hero__rail { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.match { color: var(--m3-primary); font-size: 13px; font-weight: 700; }.competition,.team-name,.summary,.label,.value,.note,.detail-row__note,.apply-panel__title,.apply-panel__copy,.scenario-tools__label { display: block; }.competition { margin-top: 15px; color: var(--m3-primary); font-size: 13px; font-weight: 800; }.team-name { margin-top: 5px; color: var(--m3-on-surface); font-size: 24px; font-weight: 850; line-height: 1.2; letter-spacing: -0.025em; overflow-wrap: anywhere; }.summary { margin-top: 8px; color: var(--m3-on-surface-soft); font-size: 16px; line-height: 1.5; }.capacity { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--m3-outline-variant); }.capacity__row { display: flex; justify-content: space-between; color: var(--m3-on-surface-soft); font-size: 14px; font-weight: 700; }.track { height: 8px; margin-top: 10px; overflow: hidden; background: var(--m3-surface-container-high); border-radius: 99px; }.fill { height: 100%; background: var(--m3-on-success-container); }.note { margin-top: 7px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.45; }
.details-panel { margin-top: 12px; padding: 0 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.detail-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(180px,1fr); gap: 18px; align-items: center; padding: 16px 0; border-bottom: 1px solid var(--m3-outline-variant); }.detail-row:last-child { border-bottom: 0; }.label { color: var(--m3-on-surface-variant); font-size: 13px; font-weight: 700; }.value { margin-top: 5px; color: var(--m3-on-surface); font-size: 17px; font-weight: 750; }.detail-row__note { color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.45; }.skill-list { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 9px; }.skill { padding: 5px 9px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 7px; font-size: 13px; font-weight: 700; }
.apply-panel { margin-top: 14px; padding: 18px; background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 24px; }.apply-panel__title { color: var(--m3-on-surface); font-size: 18px; font-weight: 750; }.apply-panel__copy { margin-top: 5px; color: var(--m3-on-surface-soft); font-size: 14px; line-height: 1.5; }.primary,.secondary { width: 100%; min-height: 48px; margin: 14px 0 0; border-radius: 999px; font-size: 15px; font-weight: 700; }.primary { color: var(--m3-on-primary); background: var(--m3-primary); }.primary.blocked { color: var(--m3-on-danger-container); background: var(--m3-danger-border); }.secondary { margin-top: 8px; color: var(--m3-on-primary-container); background: transparent; border: 1px solid var(--m3-primary-border); }
.scenario-tools { padding: 2px 0 4px; }.scenario-tools__label { padding: 0 18px; color: var(--m3-on-surface-variant); font-size: 13px; font-weight: 700; }.scenario-panel__scroll { margin: 9px 0 4px; white-space: nowrap; }.scenario-panel__items { display: inline-flex; gap: 8px; padding: 0 18px; }.scenario-chip { min-height: 44px; margin: 0; padding: 0 13px; color: var(--m3-on-surface-soft); background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 10px; font-size: 13px; }.scenario-chip.active { color: var(--m3-on-primary); background: var(--m3-primary); border-color: var(--m3-primary); font-weight: 700; }
@media (min-width: 680px) { .content { padding: 26px 40px calc(138px + env(safe-area-inset-bottom)); } }
@media (max-width: 520px) { .detail-row { display: block; }.detail-row__note { margin-top: 8px; } }
</style>

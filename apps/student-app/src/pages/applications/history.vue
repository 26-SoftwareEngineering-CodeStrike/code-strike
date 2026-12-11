<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { ApplicationHistoryItem, PrototypeActor } from '@codestrike/contracts'
import { currentTransportConfig } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { isAuthenticated } from '../../api/session'
import { buildSignInUrl } from '../auth/login.vue'
import { t, tFeedback, tStatus } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const applications = ref<ApplicationHistoryItem[]>([])
const loading = ref(true)
const errorMessage = ref('')
const feedback = ref('')
const labOpen = ref(false)

/**
 * The sign-in call to action belongs to the API build only. Mock mode keeps its
 * deterministic "Owner access required" panel.
 */
const apiMode = currentTransportConfig().mode === 'api'
const needsSignIn = computed(() => apiMode && !isAuthenticated())
function signIn() { uni.navigateTo({ url: buildSignInUrl('/pages/applications/history') }) }

onShow(initialize)

async function initialize() {
  loading.value = true
  if (personaAvailable) {
    const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()])
    actors.value = available.filter((actor) => ['visitor', 'student-alex'].includes(actor.id))
    actorId.value = current.id
  }
  await loadHistory()
}
async function loadHistory() {
  loading.value = true; errorMessage.value = ''
  const result = await api.listMyApplications()
  if (result.ok) applications.value = result.data || []
  else { applications.value = []; errorMessage.value = tFeedback(result.message, result.code) }
  loading.value = false
}
async function selectActor(id: string) {
  const result = await api.selectPrototypeActor(id); if (result.ok) actorId.value = id; feedback.value = ''; await loadHistory()
}
function confirmAction(title: string, content: string, action: () => Promise<void>) {
  uni.showModal({ title, content, success: (result) => { if (result.confirm) action() } })
}
function withdraw(item: ApplicationHistoryItem) {
  confirmAction(t('apps.withdrawTitle'), t('apps.withdrawContent'), async () => {
    const result = await api.withdrawApplication(item.id); feedback.value = tFeedback(result.message, result.code); await loadHistory()
  })
}
function reapply(item: ApplicationHistoryItem) {
  confirmAction(t('apps.reapplyTitle'), t('apps.reapplyContent'), async () => {
    const result = await api.reapply(item.id); feedback.value = tFeedback(result.message, result.code); await loadHistory()
  })
}
function statusClass(status: string) { return `status--${status.toLowerCase()}` }
function formatTimestamp(value: string): string {
  if (!value) return ''
  return value.includes('T') ? value.replace('T', ' ').slice(0, 16) : value
}
function openCaptainReview() { uni.navigateTo({ url: '/pages/captain/review' }) }
/** The Mock team id only exists in the prototype, so API mode browses the real list. */
function browseRecruitment() { if (personaAvailable) uni.navigateTo({ url: '/pages/recruitment/detail?id=team-alpha' }); else uni.reLaunch({ url: '/pages/index/index' }) }
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :demo="personaAvailable" :eyebrow="t('apps.eyebrow')" :title="t('apps.title')" @demo="labOpen = true" />
    <view class="content">
      <text v-if="feedback" class="feedback">{{ feedback }}</text>
      <StatePanel v-if="loading" :title="t('apps.loadingTitle')" :message="t('apps.loadingMsg')" />
      <StatePanel v-else-if="needsSignIn" :title="t('apps.signInTitle')" :message="t('apps.signInMsg')" :action-label="t('common.signIn')" @action="signIn" />
      <StatePanel v-else-if="errorMessage" :title="t('apps.ownerRequired')" :message="errorMessage" />
      <StatePanel v-else-if="applications.length === 0" :title="t('apps.emptyTitle')" :message="t('apps.emptyMsg')" />
      <view v-else class="history">
        <view class="intro"><text class="intro__label">{{ t('apps.introLabel') }}</text><text class="intro__copy">{{ t('apps.introCopy') }}</text></view>
        <view v-for="item in applications" :key="item.id" class="application-card">
          <view class="application-card__top"><view><text class="competition">{{ item.competitionTitle }}</text><text class="team">{{ item.teamName }}</text></view><text class="status" :class="statusClass(item.status)">{{ tStatus(item.status) }}</text></view>
          <view class="dates"><text>{{ t('apps.submitted', { date: formatTimestamp(item.submittedDate) }) }}</text><text>{{ t('apps.updated', { date: formatTimestamp(item.updatedDate) }) }}</text></view>
          <text v-if="item.reason" class="reason">{{ item.reason }}</text>
          <view v-if="item.status === 'Approved'" class="membership" :class="{ current: item.isCurrentMembership }">{{ item.isCurrentMembership ? t('apps.currentMembership') : t('apps.historicalApproval') }}</view>
          <button v-if="item.canWithdraw" class="action action--withdraw" @click="withdraw(item)">{{ t('apps.withdrawButton') }}</button>
          <button v-else-if="item.canReapply" class="action" @click="reapply(item)">{{ t('apps.reapplyButton') }}</button>
        </view>
      </view>
      <button class="browse-link" @click="browseRecruitment">{{ personaAvailable ? t('apps.browseAlpha') : t('apps.browsePublished') }}</button>
      <button class="captain-link" @click="openCaptainReview">{{ t('apps.captainReview') }}</button>
    </view><PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false" /><CsBottomNav active="Teams" /></view>
</template>

<style scoped>
.content { max-width:860px; margin:0 auto; padding:20px 16px; padding-bottom:calc(128px + constant(safe-area-inset-bottom)); padding-bottom:calc(128px + env(safe-area-inset-bottom)); }.feedback { display:block; margin:0 0 14px; padding:13px 15px; color:var(--m3-on-surface-soft); background:var(--m3-primary-container); border-radius:12px; font-size:14px; }.history { display:flex; flex-direction:column; gap:12px; margin-top:14px; }.intro { padding:16px 18px; color:var(--m3-on-surface-soft); background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.intro__label,.intro__copy,.competition,.team,.reason,.membership { display:block; }.intro__label { color:var(--m3-on-surface); font-size:18px; font-weight:750; letter-spacing:0; }.intro__copy { margin-top:5px; color:var(--m3-on-surface-variant); font-size:14px; line-height:1.5; }.application-card { padding:18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.application-card__top { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }.competition { color:var(--m3-on-surface-variant); font-size:13px; line-height:1.35; }.team { margin-top:4px; color:var(--m3-on-surface); font-size:20px; font-weight:750; }.status { flex:none; padding:5px 9px; border-radius:7px; font-size:12px; font-weight:750; }.status--pending{color:var(--m3-on-warning-container);background:var(--m3-warning-container)}.status--approved{color:var(--m3-on-success-container);background:var(--m3-success-container)}.status--rejected{color:var(--m3-on-danger-container);background:var(--m3-danger-container)}.status--withdrawn{color:var(--m3-on-surface-variant);background:var(--m3-surface-container)}.status--invalidated{color:var(--m3-on-surface-soft);background:var(--m3-outline-variant)}.dates { display:flex; flex-wrap:wrap; gap:6px 16px; margin-top:14px; color:var(--m3-on-surface-variant); font-size:13px; }.reason,.membership { margin-top:12px; padding:12px; color:var(--m3-on-surface-soft); background:var(--m3-surface-container); border-radius:10px; font-size:14px; line-height:1.45; }.membership.current { color:var(--m3-on-success-container); background:var(--m3-success-container); }.action,.browse-link,.captain-link { width:100%; min-height:46px; margin:14px 0 0; border-radius: 16px; font-size:14px; font-weight:700; }.action,.browse-link { color:var(--m3-on-primary-container); background:var(--m3-primary-container); }.action--withdraw { color:var(--m3-on-danger-container); background:var(--m3-danger-container); }.captain-link { color:var(--m3-on-surface-soft); background:var(--m3-surface-container); }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}.history{display:grid;grid-template-columns:1fr 1fr}.intro{grid-column:1/-1}}
/* Retained from the removed legacy block: not duplicated by the rules above. */
.feedback { line-height: 1.45; }
.action,.browse-link,.captain-link { padding: 20rpx; line-height: 1.2; }
</style>

<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { ref } from 'vue'
import type { CaptainPendingApplication, PrototypeActor } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { t, tFeedback } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const queue = ref<CaptainPendingApplication[]>([])
const loading = ref(true)
const errorMessage = ref('')
const feedback = ref('')
const targetTeamId = ref('')
const hasExplicitTeam = ref(false)
const labOpen = ref(false)
const rejectTarget = ref<CaptainPendingApplication | null>(null)
const rejectReason = ref('')
/** One decision at a time: a second tap must not fire a second request. */
const submitting = ref(false)

onLoad((options) => { if (typeof options?.id === 'string') { targetTeamId.value = options.id; hasExplicitTeam.value = true } })
onShow(initialize)
async function initialize() {
  if (personaAvailable) {
    const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()])
    actors.value = available.filter((actor) => ['visitor', 'captain-alpha', 'captain-delta', 'former-captain-alpha', 'admin-reviewer'].includes(actor.id))
    actorId.value = current.id
    if (!targetTeamId.value && current.captainTeamId) targetTeamId.value = current.captainTeamId
  } else if (!targetTeamId.value) {
    await resolveCaptainTeam()
  }
  await loadQueue()
}

/**
 * API mode has no demo persona, so the captain team comes from the memberships
 * the server reports. A team id in the URL never grants the captain scope: the
 * server checks the current captain of that team.
 */
async function resolveCaptainTeam() {
  const result = await api.listMyTeams()
  if (!result.ok || !result.data) { errorMessage.value = tFeedback(result.message, result.code); return }
  targetTeamId.value = result.data.current.find((team) => team.membershipRole === 'Captain')?.id ?? ''
}
async function selectActor(id: string) {
  const result = await api.selectPrototypeActor(id)
  if (result.ok) {
    actorId.value = id
    if (!hasExplicitTeam.value) targetTeamId.value = result.data?.captainTeamId || ''
  }
  feedback.value = ''
  await loadQueue()
}
async function loadQueue() {
  loading.value = true; errorMessage.value = ''
  if (!targetTeamId.value) { queue.value = []; errorMessage.value = t('captainReview.chooseTeam'); loading.value = false; return }
  const result = await api.listCaptainApplications(targetTeamId.value)
  if (result.ok) queue.value = result.data || []
  else { queue.value = []; errorMessage.value = tFeedback(result.message, result.code) }
  loading.value = false
}
function process(item: CaptainPendingApplication, decision: 'approve' | 'reject') {
  if (submitting.value) return
  // `uni.showModal` has no text input, so the optional reason needs its own dialog.
  if (decision === 'reject') { rejectTarget.value = item; rejectReason.value = ''; return }
  uni.showModal({ title: t('captainReview.approveTitle'), content: t('captainReview.approveContent'), success: async (modal) => {
    if (!modal.confirm) return
    await submitDecision(item, 'approve')
  } })
}
/** Cancelling closes the dialog and submits nothing at all. */
function cancelReject() {
  if (submitting.value) return
  rejectTarget.value = null
  rejectReason.value = ''
}
async function confirmReject() {
  const item = rejectTarget.value
  if (!item || submitting.value) return
  // A blank reason is "no reason": the client omits the field entirely rather
  // than sending an empty string that would change the request.
  const reason = rejectReason.value.trim()
  rejectTarget.value = null
  rejectReason.value = ''
  await submitDecision(item, 'reject', reason || undefined)
}
async function submitDecision(item: CaptainPendingApplication, decision: 'approve' | 'reject', reason?: string) {
  if (submitting.value) return
  submitting.value = true
  try {
    const result = decision === 'approve' ? await api.approveApplication(item.id) : await api.rejectApplication(item.id, reason)
    feedback.value = tFeedback(result.message, result.code)
    await loadQueue()
  } finally {
    submitting.value = false
  }
}
function openRevisionReview() { uni.navigateTo({ url: `/pages/prototype/recruitment-review?id=${targetTeamId.value}` }) }
</script>

<template>
  <view class="page-shell" :class="themeClass"><CsHeader back :demo="personaAvailable" :eyebrow="t('captainReview.eyebrow')" :title="t('captainReview.title')" @demo="labOpen = true" />
    <view class="content">
      <text v-if="feedback" class="feedback">{{ feedback }}</text>
      <StatePanel v-if="loading" :title="t('captainReview.loadingTitle')" :message="t('captainReview.loadingMsg')" />
      <StatePanel v-else-if="errorMessage" :title="t('captainReview.deniedTitle')" :message="errorMessage" />
      <StatePanel v-else-if="queue.length === 0" :title="t('captainReview.emptyTitle')" :message="t('captainReview.emptyMsg')" />
      <view v-else class="queue">
        <view class="privacy-note"><text class="privacy-note__title">{{ t('captainReview.privacyTitle') }}</text><text class="privacy-note__copy">{{ t('captainReview.privacyCopy') }}</text></view>
        <view v-for="item in queue" :key="item.id" class="applicant-card">
          <view class="applicant-card__top"><view><text class="eyebrow">{{ item.teamName }} · {{ item.submittedDate }}</text><text class="name" :class="{ 'name--not-matched': item.matchStatus === 'NotMatched' }">{{ item.applicant.name }}</text></view><text class="match" :class="{ mismatch: item.matchStatus === 'NotMatched' }">{{ item.matchStatus === 'NotMatched' ? t('captainReview.notMatched') : t('captainReview.matched') }}</text></view>
          <view class="fields"><view><text class="field__label">{{ t('captainReview.college') }}</text><text class="field__value">{{ item.applicant.college }}</text></view><view><text class="field__label">{{ t('captainReview.sex') }}</text><text class="field__value">{{ item.applicant.sex }}</text></view><view><text class="field__label">{{ t('captainReview.skillTags') }}</text><view class="skills"><text v-for="skill in item.applicant.skillTags" :key="skill">{{ skill }}</text></view></view><view><text class="field__label">{{ t('captainReview.briefCv') }}</text><text class="field__value">{{ item.applicant.briefCv }}</text></view></view>
          <text v-if="item.matchStatus === 'NotMatched'" class="advisory">{{ t('captainReview.advisory') }}</text>
          <view class="actions"><button class="reject" :disabled="submitting" @click="process(item, 'reject')">{{ t('captainReview.reject') }}</button><button class="approve" :disabled="submitting" @click="process(item, 'approve')">{{ t('captainReview.approve') }}</button></view>
        </view>
      </view>
    </view>
    <view v-if="rejectTarget" class="reason-overlay"><button class="reason-overlay__backdrop" :aria-label="t('captainReview.rejectReasonCancel')" @click="cancelReject" /><view class="reason-dialog" role="dialog" :aria-label="t('captainReview.rejectReasonTitle')"><text class="reason-dialog__title">{{ t('captainReview.rejectReasonTitle') }}</text><textarea v-model="rejectReason" class="reason-dialog__input" :maxlength="255" :placeholder="t('captainReview.rejectReasonPlaceholder')" /><text class="reason-dialog__hint">{{ t('captainReview.rejectReasonHint') }}</text><view class="reason-dialog__actions"><button class="reason-dialog__cancel" :disabled="submitting" @click="cancelReject">{{ t('captainReview.rejectReasonCancel') }}</button><button class="reason-dialog__confirm" :disabled="submitting" @click="confirmReject">{{ t('captainReview.rejectReasonConfirm') }}</button></view></view></view><PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false"><template #tools><view v-if="targetTeamId === 'team-delta' && (actorId === 'captain-delta' || actorId === 'admin-reviewer')" class="review-lab"><text class="review-lab__label">{{ t('captainReview.labLabel') }}</text><text class="review-lab__copy">{{ t('captainReview.labCopy') }}</text><button @click="openRevisionReview">{{ t('captainReview.labButton') }}</button></view></template></PersonaSwitcher><CsBottomNav active="Teams" /></view>
</template>

<style scoped>
.content { max-width:900px; margin:0 auto; padding:20px 16px; padding-bottom:calc(128px + constant(safe-area-inset-bottom)); padding-bottom:calc(128px + env(safe-area-inset-bottom)); }.feedback { display:block; margin:0 0 14px; padding:13px 15px; color:var(--m3-on-surface-soft); background:var(--m3-primary-container); border-radius:12px; font-size:14px; }.review-lab { margin:0 18px 12px; padding:14px; color:var(--m3-on-surface-soft); background:var(--m3-warning-container); border:1px solid var(--m3-warning-border); border-radius:12px; }.review-lab__label,.review-lab__copy,.privacy-note__title,.privacy-note__copy,.eyebrow,.name,.field__label,.field__value,.advisory { display:block; }.review-lab__label { color:var(--m3-on-warning-container); font-size:14px; font-weight:750; letter-spacing:0; }.review-lab__copy { margin-top:4px; font-size:13px; line-height:1.45; }.review-lab button { min-height:44px; margin:12px 0 0; padding:0 13px; color:var(--m3-on-primary-container); background: var(--m3-surface-container-low); border-radius:10px; font-size:14px; font-weight:700; }.queue { display:flex; flex-direction:column; gap:12px; margin-top:14px; }.privacy-note { padding:15px 16px; color:var(--m3-on-success-container); background:var(--m3-success-container); border:1px solid var(--m3-success-border); border-radius: 20px; }.privacy-note__title { font-size:15px; font-weight:750; }.privacy-note__copy { margin-top:3px; color:var(--m3-on-success-container); font-size:14px; line-height:1.45; }.applicant-card { padding:18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.applicant-card__top { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }.eyebrow { color:var(--m3-on-surface-variant); font-size:13px; }.name { margin-top:5px; color:var(--m3-on-surface); font-size:21px; font-weight:750; }.name--not-matched { color:var(--m3-on-danger-container); text-decoration:none; }.match { flex:none; padding:5px 8px; color:var(--m3-on-success-container); background:var(--m3-success-container); border-radius:7px; font-size:12px; font-weight:750; }.match.mismatch { color:var(--m3-on-danger-container); background:var(--m3-danger-container); }.fields { display:grid; gap:14px; margin-top:17px; padding-top:16px; border-top:1px solid var(--m3-outline-variant); }.field__label { color:var(--m3-on-surface-variant); font-size:12px; font-weight:750; letter-spacing:.04em; }.field__value { margin-top:4px; color:var(--m3-on-surface-soft); font-size:15px; line-height:1.5; }.skills { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }.skills text { padding:5px 8px; color:var(--m3-on-primary-container); background:var(--m3-primary-container); border-radius:7px; font-size:13px; font-weight:650; }.advisory { margin-top:14px; padding:11px 12px; color:var(--m3-on-danger-container); background:var(--m3-danger-container); border-radius:10px; font-size:14px; line-height:1.45; }.actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:16px; }.actions button { min-height:46px; margin:0; border-radius: 16px; font-size:14px; font-weight:700; }.reject { color:var(--m3-on-danger-container); background:var(--m3-danger-container); }.approve { color: var(--m3-on-primary); background:var(--m3-primary); }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}.queue{display:grid;grid-template-columns:1fr 1fr}.privacy-note{grid-column:1/-1}.fields{grid-template-columns:1fr 1fr}}
.reason-overlay{position:fixed;z-index:60;inset:0;display:flex;align-items:center;justify-content:center;padding:20px}.reason-overlay__backdrop{position:absolute;inset:0;width:100%;height:100%;min-height:100%;margin:0;padding:0;background:var(--m3-scrim);border-radius:0}.reason-dialog{position:relative;width:100%;max-width:460px;padding:20px;background: var(--cs-glass-fill-strong); border: 1px solid var(--cs-glass-border); border-radius: 24px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur);}.reason-dialog__title,.reason-dialog__hint{display:block}.reason-dialog__title{color:var(--m3-on-surface);font-size:17px;font-weight:750}.reason-dialog__input{width:100%;box-sizing:border-box;min-height:96px;margin-top:12px;padding:12px;color:var(--m3-on-surface);background: var(--m3-surface-container-low);border:1px solid var(--m3-outline-variant);border-radius:12px;font-size:15px;line-height:1.5}.reason-dialog__hint{margin-top:8px;color:var(--m3-on-surface-variant);font-size:13px;line-height:1.45}.reason-dialog__actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}.reason-dialog__actions button{min-height:46px;margin:0;border-radius: 16px;font-size:14px;font-weight:700}.reason-dialog__cancel{color:var(--m3-on-surface-soft);background:var(--m3-surface-container)}.reason-dialog__confirm{color: var(--m3-on-primary);background:var(--m3-danger)}.reason-dialog__actions button[disabled],.actions button[disabled]{opacity:.55}
/* Retained from the removed legacy block: not duplicated by the rules above. */
.feedback { line-height: 1.45; }
.actions button { padding: 20rpx; }
</style>

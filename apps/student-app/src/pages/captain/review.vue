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
  <view class="page-shell"><CsHeader back :demo="personaAvailable" :eyebrow="t('captainReview.eyebrow')" :title="t('captainReview.title')" @demo="labOpen = true" />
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
.content{max-width:900px;margin:0 auto;padding:28rpx 26rpx 210rpx}.feedback{display:block;margin:18rpx 0;padding:18rpx 20rpx;color:#25405f;background:#e4f4ff;border-radius:16rpx;font-size:21rpx;line-height:1.45}.review-lab{margin-top:20rpx;padding:24rpx;color:#dce6f5;background:#13233e;border-radius:24rpx}.review-lab__label,.review-lab__copy,.privacy-note__title,.privacy-note__copy,.eyebrow,.name,.field__label,.field__value,.advisory,.disclaimer{display:block}.review-lab__label{color:#ffb39f;font-size:20rpx;font-weight:900;letter-spacing:1.5rpx}.review-lab__copy{margin-top:10rpx;font-size:21rpx;line-height:1.5}.review-lab button{margin:18rpx 0 0;padding:17rpx;color:#0a1830;background:#fff;border-radius:15rpx;font-size:22rpx;font-weight:850}.queue{display:flex;flex-direction:column;gap:18rpx;margin-top:22rpx}.privacy-note{padding:24rpx;background:#dff8f1;border-radius:22rpx}.privacy-note__title{font-size:24rpx;font-weight:850}.privacy-note__copy{margin-top:8rpx;color:#47675f;font-size:21rpx;line-height:1.5}.applicant-card{padding:26rpx;background:#fff;border:1rpx solid #dfe6ee;border-radius:26rpx}.applicant-card__top{display:flex;align-items:flex-start;justify-content:space-between;gap:16rpx}.eyebrow{color:#748196;font-size:19rpx}.name{margin-top:8rpx;font-size:31rpx;font-weight:900}.name--not-matched{color:#c44731;text-decoration:underline;text-decoration-thickness:4rpx;text-decoration-color:#ffb5a6}.match{flex:none;padding:9rpx 13rpx;color:#075b49;background:#c9f5e9;border-radius:999rpx;font-size:18rpx;font-weight:900}.match.mismatch{color:#8a2f2c;background:#ffe0da}.fields{display:grid;gap:18rpx;margin-top:24rpx;padding-top:22rpx;border-top:1rpx solid #e4e9f0}.field__label{color:#748196;font-size:19rpx;font-weight:900;letter-spacing:1.3rpx}.field__value{margin-top:7rpx;color:#283850;font-size:22rpx;line-height:1.5}.skills{display:flex;flex-wrap:wrap;gap:8rpx;margin-top:9rpx}.skills text{padding:9rpx 13rpx;color:#193f78;background:#e6f0ff;border-radius:12rpx;font-size:20rpx;font-weight:800}.advisory{margin-top:20rpx;padding:16rpx;color:#813a2e;background:#fff0ec;border-radius:14rpx;font-size:21rpx;line-height:1.45}.actions{display:grid;grid-template-columns:1fr 1fr;gap:12rpx;margin-top:22rpx}.actions button{margin:0;padding:20rpx;border-radius:16rpx;font-size:23rpx;font-weight:850}.reject{color:#8a2f2c;background:#ffe9e4}.approve{color:#0a1830;background:#d9ff74}.disclaimer{margin-top:20rpx;color:#6c7b90;font-size:20rpx;line-height:1.5;text-align:center}@media(min-width:680px){.content{padding:40px 40px 170px}.queue{display:grid;grid-template-columns:1fr 1fr}.privacy-note{grid-column:1/-1}.fields{grid-template-columns:1fr 1fr}}
.content { max-width:900px; margin:0 auto; padding:20px 16px; padding-bottom:calc(128px + constant(safe-area-inset-bottom)); padding-bottom:calc(128px + env(safe-area-inset-bottom)); }.feedback { display:block; margin:0 0 14px; padding:13px 15px; color:#344054; background:#eef4ff; border-radius:12px; font-size:14px; }.review-lab { margin:0 18px 12px; padding:14px; color:#344054; background:#fff8e7; border:1px solid #f1dfae; border-radius:12px; }.review-lab__label,.review-lab__copy,.privacy-note__title,.privacy-note__copy,.eyebrow,.name,.field__label,.field__value,.advisory { display:block; }.review-lab__label { color:#6f4a00; font-size:14px; font-weight:750; letter-spacing:0; }.review-lab__copy { margin-top:4px; font-size:13px; line-height:1.45; }.review-lab button { min-height:44px; margin:12px 0 0; padding:0 13px; color:#1e56b3; background:#fff; border-radius:10px; font-size:14px; font-weight:700; }.queue { display:flex; flex-direction:column; gap:12px; margin-top:14px; }.privacy-note { padding:15px 16px; color:#126b57; background:#edf8f4; border:1px solid #cbe9df; border-radius:14px; }.privacy-note__title { font-size:15px; font-weight:750; }.privacy-note__copy { margin-top:3px; color:#47675f; font-size:14px; line-height:1.45; }.applicant-card { padding:18px; background:#fff; border:1px solid #dfe4ea; border-radius:16px; }.applicant-card__top { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }.eyebrow { color:#667085; font-size:13px; }.name { margin-top:5px; color:#14213d; font-size:21px; font-weight:750; }.name--not-matched { color:#9f3f38; text-decoration:none; }.match { flex:none; padding:5px 8px; color:#126b57; background:#edf8f4; border-radius:7px; font-size:12px; font-weight:750; }.match.mismatch { color:#9f3f38; background:#fff0ec; }.fields { display:grid; gap:14px; margin-top:17px; padding-top:16px; border-top:1px solid #e7ebf0; }.field__label { color:#667085; font-size:12px; font-weight:750; letter-spacing:.04em; }.field__value { margin-top:4px; color:#344054; font-size:15px; line-height:1.5; }.skills { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }.skills text { padding:5px 8px; color:#1e56b3; background:#eef4ff; border-radius:7px; font-size:13px; font-weight:650; }.advisory { margin-top:14px; padding:11px 12px; color:#813a2e; background:#fff0ec; border-radius:10px; font-size:14px; line-height:1.45; }.actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:16px; }.actions button { min-height:46px; margin:0; border-radius:11px; font-size:14px; font-weight:700; }.reject { color:#9f3f38; background:#fff0ec; }.approve { color:#fff; background:#2563eb; }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}.queue{display:grid;grid-template-columns:1fr 1fr}.privacy-note{grid-column:1/-1}.fields{grid-template-columns:1fr 1fr}}
.reason-overlay{position:fixed;z-index:60;inset:0;display:flex;align-items:center;justify-content:center;padding:20px}.reason-overlay__backdrop{position:absolute;inset:0;width:100%;height:100%;min-height:100%;margin:0;padding:0;background:rgba(20,33,61,.42);border-radius:0}.reason-dialog{position:relative;width:100%;max-width:460px;padding:20px;background:#fff;border:1px solid #dfe4ea;border-radius:18px}.reason-dialog__title,.reason-dialog__hint{display:block}.reason-dialog__title{color:#14213d;font-size:17px;font-weight:750}.reason-dialog__input{width:100%;box-sizing:border-box;min-height:96px;margin-top:12px;padding:12px;color:#14213d;background:#fff;border:1px solid #d7dee7;border-radius:12px;font-size:15px;line-height:1.5}.reason-dialog__hint{margin-top:8px;color:#667085;font-size:13px;line-height:1.45}.reason-dialog__actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}.reason-dialog__actions button{min-height:46px;margin:0;border-radius:11px;font-size:14px;font-weight:700}.reason-dialog__cancel{color:#344054;background:#eef3f8}.reason-dialog__confirm{color:#fff;background:#b42318}.reason-dialog__actions button[disabled],.actions button[disabled]{opacity:.55}
</style>

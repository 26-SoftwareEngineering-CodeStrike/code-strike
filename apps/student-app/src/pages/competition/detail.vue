<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref, watch } from 'vue'
import type { CompetitionDetail, RecruitmentSummary } from '@codestrike/contracts'
import { ApiError } from '@codestrike/contracts/http'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import CommunityFeed from '../../components/CommunityFeed.vue'
import RecruitmentCard from '../../components/RecruitmentCard.vue'
import StatePanel from '../../components/StatePanel.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { t, type MessageKey } from '../../i18n/index'

type CommunityTab = 'Overview' | 'Discussion' | 'Resources' | 'Recruitment'
const api = createStudentApiClient()
const apiMode = Boolean(api.community)
const refresh = ref(0)
const competitionId = ref('competition-demo-1')
const competition = ref<CompetitionDetail | null>(null)
const recruitments = ref<RecruitmentSummary[]>([])
const activeTab = ref<CommunityTab>('Overview')
const loading = ref(true)
const errorMessage = ref('')
const errorTitle = ref('')
/**
 * API mode serves no resource module, so the Resources tab does not exist
 * there. Mock mode keeps the tab and its card unchanged.
 */
const tabs = computed<CommunityTab[]>(() =>
  apiMode
    ? ['Overview', 'Discussion', 'Recruitment']
    : ['Overview', 'Discussion', 'Resources', 'Recruitment'],
)
const tabKeys: Record<CommunityTab, MessageKey> = {
  Overview: 'compDetail.tabOverview',
  Discussion: 'compDetail.tabDiscussion',
  Resources: 'compDetail.tabResources',
  Recruitment: 'compDetail.tabRecruitment',
}
const isExpired = computed(() => competition.value?.deadlineStatus === 'AfterDeadline')

/** A tab selected in a mode that does not offer it must never render an empty panel. */
function normalizeTab() {
  if (!tabs.value.includes(activeTab.value)) activeTab.value = 'Overview'
}
watch([tabs, activeTab], normalizeTab)

onLoad(options => {
  if (typeof options?.id === 'string' && options.id) competitionId.value = options.id
  // `?tab=` is only honoured when that tab exists in the current mode.
  if (tabs.value.includes(options?.tab as CommunityTab)) activeTab.value = options!.tab as CommunityTab
  loadPage()
})
onShow(() => { refresh.value++ })
async function loadPage() { loading.value = true; errorMessage.value = ''; errorTitle.value = ''; try { const [detail, recruitmentItems] = await Promise.all([api.getCompetition(competitionId.value), api.listRecruitments(competitionId.value)]); competition.value = detail; recruitments.value = recruitmentItems; normalizeTab() } catch (error) { const panel = toStatePanel(error); errorMessage.value = panel.message; errorTitle.value = error instanceof ApiError ? panel.title : '' } finally { loading.value = false } }
function selectTab(tab: CommunityTab) {
  if (!tabs.value.includes(tab)) return
  if (apiMode && tab !== activeTab.value && (tab === 'Discussion' || activeTab.value === 'Discussion')) {
    uni.redirectTo({url: `/pages/competition/detail?id=${encodeURIComponent(competitionId.value)}&tab=${tab}`})
  } else activeTab.value = tab
}
function openRecruitment(id: string) { uni.navigateTo({ url: `/pages/recruitment/detail?id=${id}` }) }
function copyOfficialSource() { if (!competition.value) return; uni.setClipboardData({ data: competition.value.officialSourceUrl, success: () => uni.showToast({ title: t('compDetail.sourceCopied'), icon: 'none' }) }) }
function showPostBoundary() { uni.showModal({ title: t('compDetail.postBoundaryTitle'), content: t('compDetail.postBoundaryContent'), showCancel: false }) }
const formatDate = (value: string) => value.slice(0, 10)
</script>

<template>
  <view class="page-shell">
    <CsHeader back :eyebrow="t('compDetail.eyebrow')" :title="competition?.title || t('compDetail.defaultTitle')" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('compDetail.loadingTitle')" :message="t('compDetail.loadingMsg')" />
      <StatePanel v-else-if="errorMessage || !competition" :title="errorTitle || t('compDetail.errorTitle')" :message="errorMessage || t('compDetail.notFound')" :action-label="t('common.tryAgain')" @action="loadPage" />
      <template v-else>
        <view v-if="isExpired" class="deadline-banner"><view><text class="deadline-banner__title">{{ t('compDetail.closedBannerTitle') }}</text><text class="deadline-banner__copy">{{ t('compDetail.closedBannerCopy') }}</text></view><StatusBadge :label="t('compDetail.closedBadge')" tone="warning" /></view>
        <view class="identity">
          <view class="identity__rail"><text class="identity__category">{{ competition.category }}</text><StatusBadge :label="isExpired ? t('compDetail.regClosed') : t('compDetail.regOpen')" :tone="isExpired ? 'warning' : 'positive'" /></view>
          <text class="identity__title">{{ competition.title }}</text>
          <text class="identity__description">{{ competition.description }}</text>
          <view class="identity__stats" :class="{ 'identity__stats--single': apiMode }"><view v-if="!apiMode"><text class="stat__value">{{ competition.community.discussionCount }}</text><text class="stat__label">{{ t('compDetail.statPosts') }}</text></view><view v-if="!apiMode"><text class="stat__value">{{ competition.community.resourceCount }}</text><text class="stat__label">{{ t('compDetail.statResources') }}</text></view><view><text class="stat__value">{{ competition.maximumTeamSize }}</text><text class="stat__label">{{ t('compDetail.statTeamLimit') }}</text></view></view>
        </view>

        <view class="tabs" role="tablist" :aria-label="t('compDetail.tabsAria')"><view class="tabs__inner" :class="{ 'tabs__inner--three': apiMode }"><button v-for="tab in tabs" :key="tab" class="tabs__item" :class="{ 'tabs__item--active': activeTab === tab }" :aria-selected="activeTab === tab" @click="selectTab(tab)">{{ t(tabKeys[tab]) }}</button></view></view>

        <view v-if="activeTab === 'Overview'" class="panel-stack">
          <view class="info-list"><view class="info-row"><text class="info-row__label">{{ t('compDetail.eligibility') }}</text><text class="info-row__value">{{ competition.eligibility }}</text></view><view class="info-row"><text class="info-row__label">{{ t('compDetail.deadline') }}</text><text class="info-row__value">{{ formatDate(competition.registrationDeadline) }}</text></view><view class="info-row"><text class="info-row__label">{{ t('compDetail.teamSize') }}</text><text class="info-row__value">{{ t('compDetail.teamSizeValue', { max: competition.maximumTeamSize }) }}</text></view><button class="source-action" @click="copyOfficialSource">{{ t('compDetail.copySource') }}</button></view>
          <button class="next-card" @click="selectTab('Recruitment')"><view><text class="next-card__title">{{ t('compDetail.findTeamTitle') }}</text><text class="next-card__copy">{{ t('compDetail.findTeamCopy') }}</text></view><text class="next-card__arrow">›</text></button>
        </view>
        <CommunityFeed v-else-if="activeTab === 'Discussion' && apiMode" :competition-id="competitionId" :refresh="refresh" />
        <view v-else-if="activeTab === 'Discussion'" class="panel-stack"><view class="community-item"><text class="community-item__meta">{{ t('compDetail.pinnedMeta') }}</text><text class="community-item__title">{{ t('compDetail.pinnedTitle') }}</text><text class="community-item__copy">{{ t('compDetail.pinnedCopy') }}</text></view><button class="secondary-action" @click="showPostBoundary">{{ t('compDetail.writePost') }}</button></view>
        <view v-else-if="activeTab === 'Resources' && !apiMode" class="panel-stack"><view class="community-item"><text class="community-item__meta">{{ t('compDetail.resourceMeta') }}</text><text class="community-item__title">{{ t('compDetail.resourceTitle') }}</text><text class="community-item__copy">{{ t('compDetail.resourceCopy') }}</text></view></view>
        <view v-else class="panel-stack"><view class="section-title"><text>{{ t('compDetail.recruitingTeams') }}</text><text>{{ recruitments.length }}</text></view><StatePanel v-if="recruitments.length === 0" compact :title="t('compDetail.noRecruitmentTitle')" :message="t('compDetail.noRecruitmentMsg')" /><RecruitmentCard v-for="item in recruitments" :key="item.id" :recruitment="item" @open="openRecruitment" /></view>
      </template>
    </view>
    <CsBottomNav active="Competitions" />
  </view>
</template>

<style scoped>
.content { max-width: 920px; margin: 0 auto; padding: 18px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.deadline-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px; padding: 15px; color: #6f4a00; background: #fff8e7; border: 1px solid #f1dfae; border-radius: 14px; }.deadline-banner__title,.deadline-banner__copy { display: block; }.deadline-banner__title { font-size: 16px; font-weight: 750; }.deadline-banner__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.identity { padding: 18px; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 16px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.identity__rail { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.identity__category { display: inline-flex; align-items: center; min-height: 24px; max-width: 100%; padding: 3px 9px; overflow: hidden; color: #344054; background: #eef3f8; border: 1px solid #dfe4ea; border-radius: 7px; font-size: 12px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }.identity__title { display: block; margin-top: 14px; overflow-wrap: anywhere; color: #14213d; font-size: 24px; font-weight: 780; line-height: 1.25; letter-spacing: -.02em; }.identity__description { display: block; margin-top: 8px; color: #344054; font-size: 16px; line-height: 1.55; }.identity__stats { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; margin-top: 18px; }.identity__stats.identity__stats--single { grid-template-columns: minmax(0,1fr); max-width: 220px; }.identity__stats > view { padding: 12px; background: #fff; border: 1px solid #e1e6ec; border-radius: 12px; }.stat__value,.stat__label { display: block; }.stat__value { color: #14213d; font-size: 20px; font-weight: 780; }.stat__label { margin-top: 2px; color: #667085; font-size: 12px; }
.tabs { margin: 22px 0 18px; border: 1px solid var(--cs-glass-border); border-radius: 14px; background: var(--cs-glass-fill); box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.tabs__inner { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 0; width: 100%; padding: 5px 2px; }.tabs__inner.tabs__inner--three { grid-template-columns: repeat(3,minmax(0,1fr)); }.tabs__item { min-width: 0; min-height: 44px; margin: 0; padding: 0; overflow: hidden; color: #667085; background: transparent; border-radius: 10px; font-size: 12px; font-weight: 650; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; }.tabs__item--active { color: #14213d; background: #eef3f8; box-shadow: inset 0 -2px #2563eb; }
.panel-stack { display: flex; flex-direction: column; gap: 13px; }.info-list,.community-item { padding: 18px; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 16px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.info-row { display: grid; grid-template-columns: 92px 1fr; gap: 12px; padding: 13px 0; border-bottom: 1px solid #e7ebf0; }.info-row:first-child { padding-top: 0; }.info-row__label { color: #667085; font-size: 14px; }.info-row__value { color: #344054; font-size: 15px; font-weight: 600; line-height: 1.45; }.source-action,.secondary-action { width: 100%; min-height: 46px; margin: 15px 0 0; color: #fff; background: #2563eb; border-radius: 12px; font-size: 15px; font-weight: 700; }
.next-card { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 0; margin: 0; padding: 17px 18px; text-align: left; color: #14213d; background: #eaf1ff; border: 1px solid #cfddf7; border-radius: 15px; }.next-card__title,.next-card__copy { display: block; }.next-card__title { font-size: 18px; font-weight: 750; }.next-card__copy { margin-top: 3px; color: #526581; font-size: 14px; }.next-card__arrow { color: #2563eb; font-size: 28px; }
.community-item__meta,.community-item__title,.community-item__copy { display: block; }.community-item__meta { color: #667085; font-size: 13px; font-weight: 700; }.community-item__title { margin-top: 9px; color: #14213d; font-size: 19px; font-weight: 750; line-height: 1.35; }.community-item__copy { margin-top: 7px; color: #667085; font-size: 15px; line-height: 1.5; }
.section-title { display: flex; align-items: center; justify-content: space-between; padding: 2px; color: #14213d; font-size: 20px; font-weight: 750; }.section-title text:last-child { color: #667085; font-size: 14px; }
@media (min-width: 680px) { .content { padding: 26px 40px calc(138px + env(safe-area-inset-bottom)); }.identity__stats { max-width: 600px; }.panel-stack { gap: 16px; }.tabs { margin-right: 0; margin-left: 0; } }
@media (max-width: 340px) { .identity__stats > view { padding: 10px 8px; }.info-row { grid-template-columns: 78px 1fr; } }
</style>

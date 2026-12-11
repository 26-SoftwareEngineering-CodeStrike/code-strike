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
import { themeClass } from '../../theme/index'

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
  <view class="page-shell" :class="themeClass">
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
.content { max-width: 920px; margin: 0 auto; padding: 18px 16px; padding-bottom: calc(132px + constant(safe-area-inset-bottom)); padding-bottom: calc(132px + env(safe-area-inset-bottom)); }
.deadline-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px; padding: 16px 18px; color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); border-radius: 22px; }
.deadline-banner__title, .deadline-banner__copy { display: block; }
.deadline-banner__title { font-size: 16px; font-weight: 800; }
.deadline-banner__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.identity { padding: 22px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: var(--m3-radius-xl); box-shadow: var(--m3-shadow-soft); }
.identity__rail { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.identity__category { display: inline-flex; align-items: center; min-height: 26px; max-width: 100%; padding: 4px 12px; overflow: hidden; color: var(--m3-on-secondary-container); background: var(--m3-secondary-container); border-radius: 999px; font-size: 12px; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
.identity__title { display: block; margin-top: 14px; overflow-wrap: anywhere; color: var(--m3-on-surface); font-size: 26px; font-weight: 850; line-height: 1.2; letter-spacing: -0.025em; }
.identity__description { display: block; margin-top: 10px; color: var(--m3-on-surface-soft); font-size: 15px; line-height: 1.6; }
.identity__stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 18px; }
.identity__stats.identity__stats--single { grid-template-columns: minmax(0, 1fr); max-width: 220px; }
.identity__stats > view { padding: 14px 16px; background: var(--m3-surface-container); border-radius: 20px; }
.stat__value, .stat__label { display: block; }
.stat__value { color: var(--m3-on-surface); font-size: 22px; font-weight: 850; font-variant-numeric: tabular-nums; }
.stat__label { margin-top: 3px; color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 700; }
/* M3 Expressive Segmented Pill Tabs */
.tabs { margin: 20px 0 18px; padding: 5px 6px; border: 1px solid var(--m3-outline-variant); border-radius: 26px; background: var(--m3-surface-container); }
.tabs__inner { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; width: 100%; }
.tabs__inner.tabs__inner--three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.tabs__item { min-width: 0; min-height: 44px; margin: 0; padding: 0 4px; overflow: hidden; color: var(--m3-on-surface-variant); background: transparent; border-radius: 999px; font-size: 12px; font-weight: 750; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; }
.tabs__item--active { color: var(--m3-on-primary); background: var(--m3-primary); font-weight: 800; box-shadow: 0 4px 12px var(--m3-focus-ring); }
.panel-stack { display: flex; flex-direction: column; gap: 14px; }
.info-list, .community-item { padding: 20px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: var(--m3-radius-lg); box-shadow: var(--m3-shadow-soft); }
.info-row { display: grid; grid-template-columns: 96px 1fr; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--m3-outline-variant); }
.info-row:first-child { padding-top: 0; }
.info-row__label { color: var(--m3-on-surface-variant); font-size: 13px; font-weight: 700; }
.info-row__value { color: var(--m3-on-surface); font-size: 15px; font-weight: 700; line-height: 1.45; }
.source-action, .secondary-action { width: 100%; min-height: 48px; margin: 16px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 800; box-shadow: 0 6px 16px var(--m3-focus-ring); }
.source-action:active, .secondary-action:active { border-radius: 16px; }
.next-card { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 0; margin: 0; padding: 20px; text-align: left; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: var(--m3-radius-lg); }
.next-card:active { border-radius: 20px; }
.next-card__title, .next-card__copy { display: block; }
.next-card__title { font-size: 18px; font-weight: 850; }
.next-card__copy { margin-top: 3px; color: var(--m3-on-primary-container); opacity: 0.85; font-size: 14px; }
.next-card__arrow { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 24px; line-height: 1; }
.community-item__meta, .community-item__title, .community-item__copy { display: block; }
.community-item__meta { color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; }
.community-item__title { margin-top: 8px; color: var(--m3-on-surface); font-size: 19px; font-weight: 800; line-height: 1.35; }
.community-item__copy { margin-top: 7px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.section-title { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px; color: var(--m3-on-surface); font-size: 20px; font-weight: 850; }
.section-title text:last-child { padding: 4px 10px; color: var(--m3-on-tertiary-container); background: var(--m3-tertiary-container); border-radius: 999px; font-size: 13px; font-weight: 850; }
@media (min-width: 680px) { .content { padding: 26px 40px 142px; padding-bottom: calc(142px + env(safe-area-inset-bottom)); } .identity__stats { max-width: 600px; } .panel-stack { gap: 16px; } .tabs { margin-right: 0; margin-left: 0; } }
@media (max-width: 340px) { .identity__stats > view { padding: 10px 8px; } .info-row { grid-template-columns: 78px 1fr; } }
</style>

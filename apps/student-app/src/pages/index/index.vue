<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CompetitionSummary } from '@codestrike/contracts'
import { ApiError } from '@codestrike/contracts/http'
import CompetitionCard from '../../components/CompetitionCard.vue'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { t } from '../../i18n/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const query = ref('')
const competitions = ref<CompetitionSummary[]>([])
const loading = ref(true)
const errorMessage = ref('')
const errorTitle = ref('')
const labOpen = ref(false)
const filteredCompetitions = computed(() => { const keyword = query.value.trim().toLowerCase(); return keyword ? competitions.value.filter((item) => item.title.toLowerCase().includes(keyword)) : competitions.value })

async function loadCompetitions(simulateFailure = false) { loading.value = true; errorMessage.value = ''; errorTitle.value = ''; try { competitions.value = await api.listCompetitions({ simulateFailure }) } catch (error) { competitions.value = []; const panel = toStatePanel(error); errorMessage.value = panel.message; errorTitle.value = error instanceof ApiError ? panel.title : '' } finally { loading.value = false } }
function openCompetition(id: string) { uni.navigateTo({ url: `/pages/competition/detail?id=${id}` }) }
function clearSearch() { query.value = '' }
function submitCompetition() {
  if (api.community) return uni.navigateTo({url: '/pages/community/submissions'})
  uni.showModal({ title: t('index.pilotTitle'), content: t('index.pilotContent'), showCancel: false })
}
loadCompetitions()
</script>

<template>
  <view class="page-shell">
    <CsHeader :demo="personaAvailable" :eyebrow="t('index.eyebrow')" :title="t('index.title')" @demo="labOpen = true" />
    <view class="content">
      <view class="intro"><text class="intro__title">{{ t('index.introTitle') }}</text><text class="intro__copy">{{ t('index.introCopy') }}</text></view>
      <view class="search-box">
        <text class="search-box__mark">⌕</text>
        <input v-model="query" class="search-box__input" confirm-type="search" :placeholder="t('index.searchPlaceholder')" />
        <button v-if="query" class="search-box__clear" :aria-label="t('index.clearSearch')" @click="clearSearch">×</button>
      </view>
      <view class="search-meta"><text>{{ t('index.publishedLabel') }}</text><button class="inline-action" @click="submitCompetition">{{ t('index.submitCompetition') }}</button></view>

      <view class="section-heading"><text class="section-heading__title">{{ t('index.sectionTitle') }}</text><text class="section-heading__count">{{ filteredCompetitions.length }}</text></view>
      <StatePanel v-if="loading" :title="t('index.loadingTitle')" :message="t('index.loadingMsg')" />
      <StatePanel v-else-if="errorMessage" :title="errorTitle || t('index.errorTitle')" :message="errorMessage" :action-label="t('common.tryAgain')" @action="loadCompetitions()" />
      <StatePanel v-else-if="filteredCompetitions.length === 0" :title="t('index.emptyTitle')" :message="t('index.emptyMsg')" :action-label="t('index.clearSearch')" @action="clearSearch" />
      <view v-else class="competition-grid"><CompetitionCard v-for="competition in filteredCompetitions" :key="competition.id" :competition="competition" @open="openCompetition" /></view>

    </view>
    <view v-if="personaAvailable" v-show="labOpen" class="prototype-overlay"><button class="prototype-overlay__backdrop" :aria-label="t('persona.close')" @click="labOpen = false" /><view class="prototype-sheet" role="dialog" :aria-label="t('persona.title')"><view class="prototype-sheet__head"><view><text class="prototype-sheet__title">{{ t('persona.title') }}</text><text class="prototype-sheet__copy">{{ t('index.labCopy') }}</text></view><button class="prototype-sheet__close" :aria-label="t('persona.close')" @click="labOpen = false">×</button></view><text class="prototype-sheet__note">{{ t('index.labNote') }}</text><button class="prototype-sheet__action" @click="loadCompetitions(true); labOpen = false">{{ t('index.simulateFailure') }}</button></view></view>
    <CsBottomNav active="Competitions" />
  </view>
</template>

<style scoped>
.content { max-width: 980px; margin: 0 auto; padding: 22px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.intro__title,.intro__copy { display: block; }.intro__title { color: #14213d; font-size: 28px; font-weight: 780; line-height: 1.2; letter-spacing: -.025em; }.intro__copy { max-width: 560px; margin-top: 7px; color: #667085; font-size: 15px; line-height: 1.5; }
.search-box { display: flex; align-items: center; min-height: 50px; margin-top: 20px; padding: 0 12px; background: #fff; border: 1px solid #d7dee7; border-radius: 14px; }.search-box:focus-within { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.1); }.search-box__mark { margin-right: 9px; color: #2563eb; font-size: 22px; }.search-box__input { flex: 1; min-width: 0; height: 48px; color: #14213d; font-size: 16px; }.search-box__clear { width: 38px; height: 38px; min-height: 38px; margin: 0; padding: 0; color: #667085; background: #eef3f8; border-radius: 10px; font-size: 22px; line-height: 38px; }
.search-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 9px 2px 0; color: #667085; font-size: 13px; }.inline-action { min-height: 44px; margin: -8px 0; padding: 0 4px; color: #2563eb; background: transparent; font-size: 14px; font-weight: 700; }
.section-heading { display: flex; align-items: center; justify-content: space-between; margin: 30px 2px 14px; }.section-heading__title { color: #14213d; font-size: 21px; font-weight: 750; }.section-heading__count { display: flex; align-items: center; justify-content: center; min-width: 28px; height: 28px; color: #475467; background: #e8edf3; border-radius: 8px; font-size: 14px; font-weight: 750; }
.competition-grid { display: grid; grid-template-columns: 1fr; gap: 13px; }
.prototype-overlay { position: fixed; z-index: 40; inset: 0; display: flex; align-items: flex-end; justify-content: center; }.prototype-overlay__backdrop { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 100%; margin: 0; padding: 0; background: rgba(20,33,61,.42); border-radius: 0; }.prototype-sheet { position: relative; width: 100%; max-width: 720px; padding: 18px 18px calc(18px + constant(safe-area-inset-bottom)); padding-bottom: calc(18px + env(safe-area-inset-bottom)); background: var(--cs-glass-fill-strong); border-top: 1px solid var(--cs-glass-border); border-radius: 20px 20px 0 0; box-shadow: var(--cs-glass-highlight), 0 -12px 36px rgba(20,33,61,.16); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.prototype-sheet__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.prototype-sheet__title,.prototype-sheet__copy,.prototype-sheet__note { display: block; }.prototype-sheet__title { color: #14213d; font-size: 16px; font-weight: 750; }.prototype-sheet__copy { margin-top: 2px; color: #667085; font-size: 13px; }.prototype-sheet__close { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; color: #475467; background: #eef3f8; border-radius: 12px; font-size: 24px; line-height: 44px; }.prototype-sheet__note { margin-top: 12px; color: #667085; font-size: 13px; line-height: 1.45; }.prototype-sheet__action { width: 100%; min-height: 46px; margin: 14px 0 0; color: #fff; background: #2563eb; border-radius: 12px; font-size: 14px; font-weight: 700; }
@media (min-width: 680px) { .content { padding: 30px 36px calc(138px + env(safe-area-inset-bottom)); }.competition-grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 18px; } }
</style>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { CompetitionSummary } from '@codestrike/contracts'
import { ApiError } from '@codestrike/contracts/http'
import CompetitionCard from '../../components/CompetitionCard.vue'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { t } from '../../i18n/index'

/** Typing must not issue a request per keystroke. */
const SEARCH_DEBOUNCE_MS = 300
/** The backend caps `limit` at 100. */
const PAGE_SIZE = 100
/** Safety stop for the paging loop; the seeded catalog is far smaller. */
const MAX_PAGES = 50

type DeadlineFilter = 'all' | 'open' | 'closed'
type SortFilter = 'nearest' | 'latest'

const api = createStudentApiClient()
const apiMode = Boolean(api.community)
const personaAvailable = api.personaSwitchingAvailable

const query = ref('')
const competitions = ref<CompetitionSummary[]>([])
const categories = ref<string[]>([])
const categoryFilter = ref('')
const deadlineFilter = ref<DeadlineFilter>('all')
const sortFilter = ref<SortFilter>('latest')
const loading = ref(true)
const errorMessage = ref('')
const errorTitle = ref('')
const labOpen = ref(false)

/**
 * Every load takes a generation number. A response whose generation is no
 * longer the current one is stale and must not touch any state, so an
 * out-of-order answer from an earlier keystroke cannot overwrite a newer one.
 */
let requestGeneration = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null
let categoryFacetPromise: Promise<void> | null = null
let unfilteredCatalog: Promise<CompetitionSummary[]> | null = null

/**
 * `GET /competitions` answers a bare array with no total count, so the only
 * proof that the catalog is complete is a page shorter than the requested
 * `limit`. Paging therefore walks `offset` forward and stops on the first
 * short page (or on the safety cap), never on a fixed page count.
 */
async function fetchCompleteResult(
  searchKeyword: string,
  simulateFailure: boolean,
): Promise<CompetitionSummary[]> {
  if (!apiMode) return api.listCompetitions({ simulateFailure })
  const all: CompetitionSummary[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const batch = await api.listCompetitions({
      simulateFailure,
      query: searchKeyword,
      offset: page * PAGE_SIZE,
      limit: PAGE_SIZE,
    })
    all.push(...batch)
    if (batch.length < PAGE_SIZE) return all
  }
  return all
}

/**
 * The unfiltered catalog is fetched once and shared between the first paint
 * and the category facet, so the chips are built from the complete catalog
 * rather than from an arbitrary first page of the current filtered result.
 */
function completeUnfilteredCatalog(): Promise<CompetitionSummary[]> {
  if (!unfilteredCatalog) {
    unfilteredCatalog = fetchCompleteResult('', false).catch((error) => {
      unfilteredCatalog = null
      throw error
    })
  }
  return unfilteredCatalog
}

/** Cached once: later searches narrow the rows but never the chip list. */
function ensureCategoryFacet(): Promise<void> {
  if (!categoryFacetPromise) {
    categoryFacetPromise = completeUnfilteredCatalog()
      .then((catalog) => {
        categories.value = Array.from(new Set(catalog.map((item) => item.category))).sort((a, b) =>
          a.localeCompare(b),
        )
        // The shared pass has been consumed; do not retain the whole catalog.
        unfilteredCatalog = null
      })
      .catch(() => {
        // A failed facet must not break the list, and must stay retryable.
        categoryFacetPromise = null
        unfilteredCatalog = null
      })
  }
  return categoryFacetPromise
}

async function loadCompetitions(simulateFailure = false) {
  const generation = ++requestGeneration
  const searchKeyword = query.value.trim()
  loading.value = true
  errorMessage.value = ''
  errorTitle.value = ''
  try {
    const result = simulateFailure
      ? await fetchCompleteResult(searchKeyword, true)
      : searchKeyword
        ? await fetchCompleteResult(searchKeyword, false)
        : await completeUnfilteredCatalog()
    if (generation !== requestGeneration) return
    competitions.value = result
  } catch (error) {
    if (generation !== requestGeneration) return
    competitions.value = []
    const panel = toStatePanel(error)
    errorMessage.value = panel.message
    errorTitle.value = error instanceof ApiError ? panel.title : ''
  } finally {
    if (generation === requestGeneration) loading.value = false
  }
}

function scheduleSearch(delay: number) {
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
  // Mock mode has no server-side `q`; it keeps filtering the fetched list
  // locally, exactly as before, so it never re-requests on a keystroke.
  if (!apiMode) return
  searchTimer = setTimeout(() => {
    searchTimer = null
    loadCompetitions()
  }, delay)
}

watch(query, () => scheduleSearch(SEARCH_DEBOUNCE_MS))

const hasActiveFilters = computed(
  () =>
    Boolean(query.value.trim()) ||
    categoryFilter.value !== '' ||
    deadlineFilter.value !== 'all' ||
    sortFilter.value !== 'latest',
)

/**
 * `deadlineStatus` is computed by the backend as
 * `registration_deadline > utcnow()`, so the open/closed boundary uses the
 * server clock and UTC. The client never re-derives it.
 */
function matchesDeadline(item: CompetitionSummary): boolean {
  if (deadlineFilter.value === 'all') return true
  const open = item.deadlineStatus === 'BeforeDeadline'
  return deadlineFilter.value === 'open' ? open : !open
}

const deadlineTime = (item: CompetitionSummary) => Date.parse(item.registrationDeadline) || 0

/**
 * The server already narrowed the rows by `q` (API mode) or the keyword was
 * applied locally (Mock mode). Category, deadline status and sort are applied
 * on top of that complete searched result set, so the visible count and the
 * visible list are always the same array.
 */
const filteredCompetitions = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  const searched =
    !apiMode && keyword
      ? competitions.value.filter((item) => item.title.toLowerCase().includes(keyword))
      : competitions.value
  const byCategory = categoryFilter.value
    ? searched.filter((item) => item.category === categoryFilter.value)
    : searched
  const byDeadline = byCategory.filter(matchesDeadline)
  // "Latest" is the server order, which is `created_at desc, id`.
  if (sortFilter.value !== 'nearest') return byDeadline
  return [...byDeadline].sort(
    (a, b) => deadlineTime(a) - deadlineTime(b) || a.id.localeCompare(b.id),
  )
})

function openCompetition(id: string) { uni.navigateTo({ url: `/pages/competition/detail?id=${id}` }) }
function clearSearch() { query.value = '' }
function resetFilters() {
  if (!hasActiveFilters.value) return
  const hadQuery = Boolean(query.value.trim())
  query.value = ''
  categoryFilter.value = ''
  deadlineFilter.value = 'all'
  sortFilter.value = 'latest'
  // A cleared query already schedules the reload through the watcher.
  if (!hadQuery) scheduleSearch(0)
}
function submitCompetition() {
  if (api.community) return uni.navigateTo({url: '/pages/community/submissions'})
  uni.showModal({ title: t('index.pilotTitle'), content: t('index.pilotContent'), showCancel: false })
}

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = null
  // Nothing may write state after the page is gone.
  requestGeneration += 1
})

loadCompetitions()
ensureCategoryFacet()
</script>

<template>
  <view class="page-shell">
    <CsHeader :demo="personaAvailable" :eyebrow="t('index.eyebrow')" :title="t('index.title')" @demo="labOpen = true" />
    <view class="content">
      <view class="hero">
        <view class="intro"><text class="intro__title">{{ t('index.introTitle') }}</text><text class="intro__copy">{{ t('index.introCopy') }}</text></view>
        <view class="search-box">
          <text class="search-box__mark">⌕</text>
          <input v-model="query" class="search-box__input" confirm-type="search" :placeholder="t('index.searchPlaceholder')" />
          <button v-if="query" class="search-box__clear" :aria-label="t('index.clearSearch')" @click="clearSearch">×</button>
        </view>
      </view>
      <view class="search-meta"><text>{{ t('index.publishedLabel') }}</text><button class="inline-action" @click="submitCompetition">{{ t('index.submitCompetition') }}</button></view>

      <view class="filters">
        <view class="filters__group">
          <text class="filters__label">{{ t('index.filterCategory') }}</text>
          <view class="chips">
            <button class="chip" :class="{ 'chip--active': categoryFilter === '' }" @click="categoryFilter = ''">{{ t('index.categoryAll') }}</button>
            <button v-for="category in categories" :key="category" class="chip" :class="{ 'chip--active': categoryFilter === category }" @click="categoryFilter = category">{{ category }}</button>
          </view>
        </view>
        <view class="filters__group">
          <text class="filters__label">{{ t('index.filterDeadline') }}</text>
          <view class="chips">
            <button class="chip" :class="{ 'chip--active': deadlineFilter === 'all' }" @click="deadlineFilter = 'all'">{{ t('index.deadlineAll') }}</button>
            <button class="chip" :class="{ 'chip--active': deadlineFilter === 'open' }" @click="deadlineFilter = 'open'">{{ t('index.deadlineOpen') }}</button>
            <button class="chip" :class="{ 'chip--active': deadlineFilter === 'closed' }" @click="deadlineFilter = 'closed'">{{ t('index.deadlineClosed') }}</button>
          </view>
        </view>
        <view class="filters__group">
          <text class="filters__label">{{ t('index.filterSort') }}</text>
          <view class="chips">
            <button class="chip" :class="{ 'chip--active': sortFilter === 'nearest' }" @click="sortFilter = 'nearest'">{{ t('index.sortNearest') }}</button>
            <button class="chip" :class="{ 'chip--active': sortFilter === 'latest' }" @click="sortFilter = 'latest'">{{ t('index.sortLatest') }}</button>
          </view>
        </view>
        <button v-if="hasActiveFilters" class="filters__reset" @click="resetFilters">{{ t('index.filterReset') }}</button>
      </view>

      <view class="section-heading"><text class="section-heading__title">{{ t('index.sectionTitle') }}</text><text class="section-heading__count">{{ filteredCompetitions.length }}</text></view>
      <StatePanel v-if="loading" :title="t('index.loadingTitle')" :message="t('index.loadingMsg')" />
      <StatePanel v-else-if="errorMessage" :title="errorTitle || t('index.errorTitle')" :message="errorMessage" :action-label="t('common.tryAgain')" @action="loadCompetitions()" />
      <StatePanel v-else-if="filteredCompetitions.length === 0" :title="t('index.emptyTitle')" :message="t('index.emptyMsg')" :action-label="apiMode && hasActiveFilters ? t('index.filterReset') : t('index.clearSearch')" @action="apiMode && hasActiveFilters ? resetFilters() : clearSearch()" />
      <view v-else class="competition-grid"><CompetitionCard v-for="competition in filteredCompetitions" :key="competition.id" :competition="competition" @open="openCompetition" /></view>

    </view>
    <view v-if="personaAvailable" v-show="labOpen" class="prototype-overlay"><button class="prototype-overlay__backdrop" :aria-label="t('persona.close')" @click="labOpen = false" /><view class="prototype-sheet" role="dialog" :aria-label="t('persona.title')"><view class="prototype-sheet__head"><view><text class="prototype-sheet__title">{{ t('persona.title') }}</text><text class="prototype-sheet__copy">{{ t('index.labCopy') }}</text></view><button class="prototype-sheet__close" :aria-label="t('persona.close')" @click="labOpen = false">×</button></view><text class="prototype-sheet__note">{{ t('index.labNote') }}</text><button class="prototype-sheet__action" @click="loadCompetitions(true); labOpen = false">{{ t('index.simulateFailure') }}</button></view></view>
    <CsBottomNav active="Competitions" />
  </view>
</template>

<style scoped>
.content { max-width: 980px; margin: 0 auto; padding: 18px 16px 22px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.hero { padding: 20px 16px 22px; background: #14213d; border-radius: 18px; }
.intro__title,.intro__copy { display: block; }.intro__title { color: #ffffff; font-size: 26px; font-weight: 780; line-height: 1.2; letter-spacing: -.025em; }.intro__copy { max-width: 560px; margin-top: 7px; color: #c3cddd; font-size: 15px; line-height: 1.5; }
.search-box { display: flex; align-items: center; min-height: 50px; margin-top: 20px; padding: 0 12px; background: #fff; border: 1px solid #d7dee7; border-radius: 14px; }.search-box:focus-within { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.1); }.search-box__mark { margin-right: 9px; color: #2563eb; font-size: 22px; }.search-box__input { flex: 1; min-width: 0; height: 48px; color: #14213d; font-size: 16px; }.search-box__clear { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; color: #667085; background: #eef3f8; border-radius: 10px; font-size: 22px; line-height: 44px; }
.search-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 9px 2px 0; color: #667085; font-size: 13px; }.inline-action { min-height: 44px; margin: -8px 0; padding: 0 4px; color: #2563eb; background: transparent; font-size: 14px; font-weight: 700; }
.filters { display: flex; flex-direction: column; gap: 12px; margin-top: 18px; padding: 15px; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 16px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.filters__group { display: flex; flex-direction: column; gap: 7px; }.filters__label { color: #667085; font-size: 12px; font-weight: 750; letter-spacing: .04em; }.chips { display: flex; flex-wrap: wrap; gap: 8px; }.chip { min-height: 44px; margin: 0; padding: 0 14px; color: #344054; background: #eef3f8; border-radius: 999px; font-size: 13px; font-weight: 650; line-height: 44px; }.chip--active { color: #fff; background: #2563eb; }.filters__reset { align-self: flex-start; min-height: 44px; margin: 0; padding: 0 4px; color: #2563eb; background: transparent; font-size: 14px; font-weight: 700; }
.section-heading { display: flex; align-items: center; justify-content: space-between; margin: 30px 2px 14px; }.section-heading__title { color: #14213d; font-size: 21px; font-weight: 750; }.section-heading__count { display: flex; align-items: center; justify-content: center; min-width: 28px; height: 28px; color: #475467; background: #e8edf3; border-radius: 8px; font-size: 14px; font-weight: 750; }
.competition-grid { display: grid; grid-template-columns: 1fr; gap: 13px; }
.prototype-overlay { position: fixed; z-index: 40; inset: 0; display: flex; align-items: flex-end; justify-content: center; }.prototype-overlay__backdrop { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 100%; margin: 0; padding: 0; background: rgba(20,33,61,.42); border-radius: 0; }.prototype-sheet { position: relative; width: 100%; max-width: 720px; padding: 18px 18px calc(18px + constant(safe-area-inset-bottom)); padding-bottom: calc(18px + env(safe-area-inset-bottom)); background: var(--cs-glass-fill-strong); border-top: 1px solid var(--cs-glass-border); border-radius: 20px 20px 0 0; box-shadow: var(--cs-glass-highlight), 0 -12px 36px rgba(20,33,61,.16); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }.prototype-sheet__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.prototype-sheet__title,.prototype-sheet__copy,.prototype-sheet__note { display: block; }.prototype-sheet__title { color: #14213d; font-size: 16px; font-weight: 750; }.prototype-sheet__copy { margin-top: 2px; color: #667085; font-size: 13px; }.prototype-sheet__close { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; color: #475467; background: #eef3f8; border-radius: 12px; font-size: 24px; line-height: 44px; }.prototype-sheet__note { margin-top: 12px; color: #667085; font-size: 13px; line-height: 1.45; }.prototype-sheet__action { width: 100%; min-height: 46px; margin: 14px 0 0; color: #fff; background: #2563eb; border-radius: 12px; font-size: 14px; font-weight: 700; }
@media (min-width: 680px) { .content { padding: 26px 36px calc(138px + env(safe-area-inset-bottom)); }.hero { padding: 26px 28px 28px; }.competition-grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 18px; } }
</style>

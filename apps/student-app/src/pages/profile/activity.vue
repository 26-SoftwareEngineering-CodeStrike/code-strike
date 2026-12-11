<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { CommunityPostDto } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { sessionUser } from '../../api/session'
import { t, tStatus } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

type HubTab = 'favorites' | 'posts'

const api = createStudentApiClient()
const activeTab = ref<HubTab>('favorites')
const loading = ref(true)
const errorTitle = ref('')
const errorMessage = ref('')
const favorites = ref<CommunityPostDto[]>([])
const posts = ref<CommunityPostDto[]>([])
const competitionNames = ref<Record<string, string>>({})

const signedIn = computed(() => sessionUser.value !== null)
const apiMode = computed(() => api.community !== null)

onLoad((options) => {
  if (options?.tab === 'posts') activeTab.value = 'posts'
  else if (options?.tab === 'favorites') activeTab.value = 'favorites'
})

onShow(load)

async function load() {
  loading.value = true
  errorTitle.value = ''
  errorMessage.value = ''
  try {
    if (!api.community) return
    await api.restoreSession()
    if (!sessionUser.value) {
      favorites.value = []
      posts.value = []
      return
    }
    const [favRows, myPostRows, competitions] = await Promise.all([
      api.community.myFavorites(),
      api.community.myPosts(),
      api.listCompetitions().catch(() => []),
    ])
    favorites.value = favRows
    posts.value = myPostRows
    const map: Record<string, string> = {}
    for (const item of competitions) {
      map[item.id] = item.title
    }
    competitionNames.value = map
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    loading.value = false
  }
}

function competitionTitle(competitionId: string): string {
  return competitionNames.value[competitionId] || t('activity.competitionFallback', { id: competitionId.slice(0, 8) })
}

function statusClass(status: string): string {
  if (status === 'Approved') return 'badge--approved'
  if (status === 'Pending') return 'badge--pending'
  if (status === 'Rejected') return 'badge--rejected'
  return 'badge--neutral'
}

function openPost(post: CommunityPostDto, ownRevision = false) {
  const query = ownRevision && post.status !== 'Approved'
    ? `?id=${encodeURIComponent(post.id)}&mine=1`
    : `?id=${encodeURIComponent(post.id)}`
  uni.navigateTo({ url: `/pages/community/post${query}` })
}

function openSubmissions() {
  uni.navigateTo({ url: '/pages/community/submissions' })
}

function signIn() {
  uni.navigateTo({ url: '/pages/auth/login?back=1' })
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('activity.eyebrow')" :title="t('activity.title')" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('activity.loadingTitle')" :message="t('activity.loadingMsg')" />
      <StatePanel v-else-if="!apiMode" :title="t('activity.title')" :message="t('activity.apiRequired')" />
      <StatePanel v-else-if="errorMessage" :title="errorTitle || t('activity.errorTitle')" :message="errorMessage" :action-label="t('common.tryAgain')" @action="load" />
      <StatePanel v-else-if="!signedIn" :title="t('activity.signInTitle')" :message="t('activity.signInMsg')" :action-label="t('common.signIn')" @action="signIn" />

      <template v-else>
        <!-- Quick link banner to My Competition Submissions -->
        <view class="sub-banner">
          <view class="sub-banner__copy">
            <text class="sub-banner__title">{{ t('activity.submissionsBannerTitle') }}</text>
            <text class="sub-banner__desc">{{ t('activity.submissionsBannerCopy') }}</text>
          </view>
          <button class="sub-banner__btn" @click="openSubmissions">{{ t('activity.openSubmissions') }}</button>
        </view>

        <!-- Segmented Tab Switcher -->
        <view class="tabs" role="tablist">
          <button class="tab" :class="{ 'tab--active': activeTab === 'favorites' }" @click="activeTab = 'favorites'">
            {{ t('activity.tabFavorites', { count: favorites.length }) }}
          </button>
          <button class="tab" :class="{ 'tab--active': activeTab === 'posts' }" @click="activeTab = 'posts'">
            {{ t('activity.tabPosts', { count: posts.length }) }}
          </button>
        </view>

        <!-- Favorites Tab -->
        <template v-if="activeTab === 'favorites'">
          <StatePanel v-if="!favorites.length" compact :title="t('activity.favoritesEmptyTitle')" :message="t('activity.favoritesEmptyMsg')" />
          <view v-for="post in favorites" :key="post.id" class="post-card">
            <view class="post-card__top">
              <text class="comp-tag">{{ competitionTitle(post.competitionId) }}</text>
              <text class="post-card__author">@{{ post.username }}</text>
            </view>
            <text class="post-card__body">{{ post.text || t('feed.imagePost') }}</text>
            <view class="post-card__foot">
              <text class="post-card__meta">
                {{ post.imageIds.length ? t('feed.imagesCount', { count: post.imageIds.length }) : '' }}{{ t('feed.likesFavorites', { likes: post.likes, favorites: post.favorites }) }}
              </text>
              <button class="open-btn" @click="openPost(post, false)">{{ t('activity.openPost') }}</button>
            </view>
          </view>
        </template>

        <!-- My Posts Tab -->
        <template v-else>
          <StatePanel v-if="!posts.length" compact :title="t('activity.postsEmptyTitle')" :message="t('activity.postsEmptyMsg')" />
          <view v-for="post in posts" :key="post.revisionId" class="post-card">
            <view class="post-card__top">
              <text class="comp-tag">{{ competitionTitle(post.competitionId) }}</text>
              <text class="badge" :class="statusClass(post.status)">{{ tStatus(post.status) }}</text>
            </view>
            <text class="post-card__body">{{ post.text || t('feed.imagePost') }}</text>
            <view class="post-card__foot">
              <text class="post-card__meta">
                {{ post.imageIds.length ? t('feed.imagesCount', { count: post.imageIds.length }) : '' }}{{ post.links.length ? t('activity.linksCount', { count: post.links.length }) + ' · ' : '' }}{{ t('feed.likesFavorites', { likes: post.likes, favorites: post.favorites }) }}
              </text>
              <button class="open-btn" @click="openPost(post, true)">
                {{ post.status === 'Approved' ? t('activity.openPost') : t('activity.openDraft') }}
              </button>
            </view>
          </view>
        </template>
      </template>
    </view>
    <CsBottomNav active="Me" />
  </view>
</template>

<style scoped>
.content { max-width: 620px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.sub-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.sub-banner__copy { flex: 1; min-width: 0; }
.sub-banner__title { display: block; color: var(--m3-on-surface); font-size: 15px; font-weight: 750; }
.sub-banner__desc { display: block; margin-top: 2px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.sub-banner__btn { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; min-height: 40px; margin: 0; padding: 0 14px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 10px; font-size: 13px; font-weight: 700; line-height: 1.2; }
.tabs { display: flex; gap: 8px; margin-top: 14px; padding: 5px; background: var(--m3-surface-container); border-radius: 13px; }
.tab { display: flex; align-items: center; justify-content: center; flex: 1; min-height: 44px; margin: 0; padding: 0 10px; color: var(--m3-on-surface-soft); background: transparent; border-radius: 10px; font-size: 14px; font-weight: 700; line-height: 1.2; }
.tab::after { border: none; }
.tab--active { color: var(--m3-on-surface); background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); }
.post-card { margin-top: 12px; padding: 16px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.post-card__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.comp-tag { max-width: 72%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 3px 9px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 8px; font-size: 12px; font-weight: 700; }
.post-card__author { color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 600; }
.badge { padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 750; }
.badge--approved { color: var(--m3-on-success-container); background: var(--m3-success-container); border: 1px solid var(--m3-success-border); }
.badge--pending { color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); }
.badge--rejected { color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); }
.badge--neutral { color: var(--m3-on-surface-soft); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); }
.post-card__body { display: block; margin-top: 10px; color: var(--m3-on-surface); font-size: 15px; line-height: 1.5; word-break: break-word; }
.post-card__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--m3-surface-container); }
.post-card__meta { color: var(--m3-on-surface-variant); font-size: 12px; line-height: 1.4; }
.open-btn { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; min-height: 36px; margin: 0; padding: 0 12px; color: var(--m3-primary); background: var(--m3-primary-container); border-radius: 9px; font-size: 13px; font-weight: 700; line-height: 1.2; }
.open-btn::after { border: none; }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}}
</style>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { NotificationDto } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import {
  notificationCategory,
  notificationLabel,
  notificationTargetUrl,
} from '../../api/notifications'
import { setUnreadCount } from '../../api/unread-state'
import { t, tNotificationCategory, tNotificationEvent, tNotificationMessage } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const pageSize = 50

const items = ref<NotificationDto[]>([])
const unreadCount = ref(0)
const filter = ref<'All' | 'Unread'>('All')
const signedIn = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const markingAll = ref(false)
const hasMore = ref(false)
const busyId = ref('')
const errorTitle = ref('')
const errorMessage = ref('')
const notice = ref('')

let generation = 0

const visibleItems = computed(() =>
  filter.value === 'Unread' ? items.value.filter((item) => !item.isRead) : items.value,
)

/**
 * The header badge reads the shared count, so every change this page makes to
 * its own count is published. Mock mode has no notifications backend and keeps
 * the shared store untouched.
 */
function publishUnreadCount(next: number) {
  unreadCount.value = next
  if (api.notifications) setUnreadCount(next)
}

onShow(() => {
  void load()
})

async function load() {
  const request = ++generation
  loading.value = true
  errorTitle.value = ''
  errorMessage.value = ''
  notice.value = ''
  if (!api.notifications) {
    signedIn.value = false
    items.value = []
    unreadCount.value = 0
    hasMore.value = false
    loading.value = false
    errorTitle.value = t('notif.apiRequiredTitle')
    errorMessage.value = t('notif.apiRequiredMsg')
    return
  }
  try {
    const user = await api.restoreSession()
    if (request !== generation) return
    signedIn.value = user !== null
    if (!user) {
      items.value = []
      publishUnreadCount(0)
      hasMore.value = false
      return
    }
    const inbox = await api.notifications.inbox(0, pageSize)
    if (request !== generation) return
    items.value = inbox.items
    publishUnreadCount(inbox.unreadCount)
    hasMore.value = inbox.items.length === pageSize
  } catch (error) {
    if (request !== generation) return
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    if (request === generation) loading.value = false
  }
}

async function loadMore() {
  if (!api.notifications || loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  errorMessage.value = ''
  try {
    const inbox = await api.notifications.inbox(items.value.length, pageSize)
    const seen = new Set(items.value.map((item) => item.id))
    items.value = [...items.value, ...inbox.items.filter((item) => !seen.has(item.id))]
    publishUnreadCount(inbox.unreadCount)
    hasMore.value = inbox.items.length === pageSize
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    loadingMore.value = false
  }
}

/**
 * Marks every unread notification as read. The button is disabled while a
 * request is in flight and the guard refuses a second call, so repeated taps
 * cannot queue duplicate requests. A failure leaves the list and the badge
 * exactly as they were.
 */
async function markAllRead() {
  if (!api.notifications || markingAll.value || unreadCount.value <= 0) return
  markingAll.value = true
  notice.value = ''
  errorMessage.value = ''
  try {
    const result = await api.markAllNotificationsRead()
    items.value = items.value.map((row) => (row.isRead ? row : { ...row, isRead: true }))
    publishUnreadCount(result.unreadCount)
    notice.value = t('notif.markedAllRead', { count: result.updatedCount })
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title || t('notif.markAllFailed')
    errorMessage.value = panel.message || t('notif.markAllFailed')
  } finally {
    markingAll.value = false
  }
}

async function toggleRead(item: NotificationDto) {
  if (!api.notifications || busyId.value) return
  busyId.value = item.id
  notice.value = ''
  try {
    const updated = await api.notifications.setRead(item.id, !item.isRead)
    items.value = items.value.map((row) => (row.id === updated.id ? updated : row))
    publishUnreadCount(Math.max(0, unreadCount.value + (updated.isRead ? -1 : 1)))
    notice.value = updated.isRead ? t('notif.markedRead') : t('notif.markedUnread')
  } catch (error) {
    notice.value = toStatePanel(error).message
  } finally {
    busyId.value = ''
  }
}

async function openTarget(item: NotificationDto) {
  const url = notificationTargetUrl(item)
  if (!url) return
  if (!item.isRead && api.notifications && !busyId.value) {
    busyId.value = item.id
    try {
      const updated = await api.notifications.setRead(item.id, true)
      items.value = items.value.map((row) => (row.id === updated.id ? updated : row))
      publishUnreadCount(Math.max(0, unreadCount.value - 1))
    } catch {
      // Destination navigation still proceeds; server reauthorizes target access.
    } finally {
      busyId.value = ''
    }
  }
  uni.navigateTo({ url })
}

function signIn() {
  uni.navigateTo({ url: '/pages/auth/login' })
}

function formatCreatedAt(value: string): string {
  if (!value) return ''
  return value.replace('T', ' ').slice(0, 16)
}

function categoryTone(event: string): 'positive' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (event.includes('Approve') || event === 'MemberJoined') return 'positive'
  if (event.includes('Reject') || event.includes('Remove') || event.includes('Dissolved') || event.includes('Invalidated')) {
    return 'danger'
  }
  if (event === 'NewApplication') return 'info'
  return 'neutral'
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('notif.eyebrow')" :title="t('notif.title')" />
    <view class="content">
      <view class="head">
        <view>
          <text class="head__title">{{ t('notif.headTitle') }}</text>
          <text class="head__copy">{{ t('notif.headCopy') }}</text>
        </view>
        <text v-if="signedIn" class="unread-pill">{{ t('notif.unreadPill', { count: unreadCount }) }}</text>
      </view>

      <StatePanel v-if="loading" :title="t('notif.loadingTitle')" :message="t('notif.loadingMsg')" />
      <StatePanel
        v-else-if="errorMessage && !items.length"
        :title="errorTitle || t('notif.errorTitle')"
        :message="errorMessage"
        :action-label="t('common.tryAgain')"
        @action="load"
      />
      <StatePanel
        v-else-if="!signedIn"
        :title="t('notif.signInTitle')"
        :message="t('notif.signInMsg')"
        :action-label="t('common.signIn')"
        @action="signIn"
      />
      <template v-else>
        <view class="toolbar">
          <view class="tabs">
            <button :class="{ active: filter === 'All' }" @click="filter = 'All'">
              {{ t('notif.tabAll', { count: items.length }) }}
            </button>
            <button :class="{ active: filter === 'Unread' }" @click="filter = 'Unread'">
              {{ t('notif.tabUnread', { count: unreadCount }) }}
            </button>
          </view>
          <view class="toolbar__actions">
            <button
              class="refresh"
              :disabled="loading || markingAll || unreadCount <= 0"
              @click="markAllRead"
            >
              {{ markingAll ? t('notif.markingAllRead') : t('notif.markAllRead') }}
            </button>
            <button class="refresh" :disabled="loading || markingAll" @click="load">{{ t('common.refresh') }}</button>
          </view>
        </view>

        <text v-if="notice" class="notice" role="status">{{ notice }}</text>
        <text v-if="errorMessage" class="error-banner" role="alert">{{ errorMessage }}</text>

        <StatePanel
          v-if="visibleItems.length === 0"
          compact
          :title="filter === 'Unread' ? t('notif.emptyUnreadTitle') : t('notif.emptyAllTitle')"
          :message="
            filter === 'Unread'
              ? t('notif.emptyUnreadMsg')
              : t('notif.emptyAllMsg')
          "
        />

        <view v-else class="list">
          <view
            v-for="item in visibleItems"
            :key="item.id"
            class="card"
            :class="{ 'card--unread': !item.isRead }"
          >
            <view class="card__top">
              <view class="card__badges">
                <view v-if="!item.isRead" class="dot" aria-hidden="true" />
                <StatusBadge
                  :label="tNotificationCategory(notificationCategory(item.event))"
                  :tone="categoryTone(item.event)"
                />
                <text class="card__state">{{ item.isRead ? t('notif.read') : t('notif.unread') }}</text>
              </view>
              <text class="card__time">{{ formatCreatedAt(item.createdAt) }}</text>
            </view>
            <text class="card__title">{{ tNotificationEvent(item.event, notificationLabel(item.event)) }}</text>
            <text class="card__message">{{ tNotificationMessage(item.event, item.message) }}</text>
            <view class="card__actions">
              <button
                class="secondary"
                :disabled="busyId === item.id"
                @click="toggleRead(item)"
              >
                {{ item.isRead ? t('notif.markUnread') : t('notif.markRead') }}
              </button>
              <button
                v-if="notificationTargetUrl(item)"
                class="primary"
                :disabled="busyId === item.id"
                @click="openTarget(item)"
              >
                {{ t('notif.openTarget') }}
              </button>
            </view>
          </view>
        </view>

        <button
          v-if="hasMore"
          class="load-more"
          :disabled="loadingMore"
          @click="loadMore"
        >
          {{ loadingMore ? t('notif.loadingMore') : t('notif.loadMore') }}
        </button>
      </template>
    </view>
    <CsBottomNav active="Me" />
  </view>
</template>

<style scoped>
.content { max-width: 900px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(132px + constant(safe-area-inset-bottom)); padding-bottom: calc(132px + env(safe-area-inset-bottom)); }
.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.head__title, .head__copy, .card__title, .card__message, .card__time, .card__state, .notice, .error-banner { display: block; }
.head__title { color: var(--m3-on-surface); font-size: 28px; font-weight: 850; line-height: 1.18; letter-spacing: -0.025em; }
.head__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.45; }
.unread-pill { flex: 0 0 auto; padding: 6px 13px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 999px; font-size: 13px; font-weight: 800; font-variant-numeric: tabular-nums; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 18px; }
.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; flex: 1 1 220px; padding: 5px; background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 999px; }
.tabs button { display: flex; align-items: center; justify-content: center; min-height: 44px; margin: 0; padding: 0 12px; color: var(--m3-on-surface-variant); background: transparent; border-radius: 999px; font-size: 14px; font-weight: 750; line-height: 1.2; }
.tabs button.active { color: var(--m3-on-primary); background: var(--m3-primary); font-weight: 800; box-shadow: 0 4px 12px var(--m3-focus-ring); }
.refresh { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; margin: 0; padding: 0 16px; color: var(--m3-on-secondary-container); background: var(--m3-secondary-container); border: 1px solid transparent; border-radius: 999px; font-size: 13px; font-weight: 800; line-height: 1.2; }
.refresh:active { border-radius: 14px; }
.refresh[disabled] { opacity: 0.5; }
.toolbar__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.notice { margin-top: 12px; padding: 12px 14px; color: var(--m3-on-success-container); background: var(--m3-success-container); border: 1px solid var(--m3-success-border); border-radius: 18px; font-size: 14px; font-weight: 650; }
.error-banner { margin-top: 12px; padding: 12px 14px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 18px; font-size: 14px; font-weight: 650; }
/* M3 Expressive Grouped Notification Cards */
.list { display: grid; gap: 6px; margin-top: 16px; }
.card { padding: 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 14px; box-shadow: var(--m3-shadow-soft); }
.card:first-child { border-radius: 24px 24px 14px 14px; }
.card:last-child { border-radius: 14px 14px 24px 24px; }
.card:only-child { border-radius: 24px; }
.card--unread { border-left: 5px solid var(--m3-primary); background: var(--m3-surface-container-lowest); }
.card__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.card__badges { display: flex; align-items: center; gap: 8px; }
.dot { width: 8px; height: 8px; background: var(--m3-primary); border-radius: 50%; }
.card__state { color: var(--m3-on-surface-variant); font-size: 12px; font-weight: 750; }
.card__time { color: var(--m3-on-surface-subtle); font-size: 12px; font-variant-numeric: tabular-nums; }
.card__title { margin-top: 10px; color: var(--m3-on-surface); font-size: 18px; font-weight: 800; line-height: 1.3; }
.card__message { margin-top: 6px; color: var(--m3-on-surface-soft); font-size: 14px; line-height: 1.5; }
.card__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.card__actions button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; margin: 0; padding: 0 16px; border-radius: 999px; font-size: 13px; font-weight: 800; line-height: 1.2; }
.card__actions button:active, .load-more:active { border-radius: 14px; }
.secondary { color: var(--m3-on-primary-container); background: var(--m3-primary-container); }
.primary { color: var(--m3-on-primary); background: var(--m3-primary); }
.load-more { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; margin-top: 14px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; font-size: 14px; font-weight: 800; line-height: 1.2; }
@media (min-width: 680px) { .content { padding: 28px 40px 142px; padding-bottom: calc(142px + env(safe-area-inset-bottom)); } }
@media (max-width: 380px) { .head { display: block; } .unread-pill { display: inline-block; margin-top: 10px; } }
</style>

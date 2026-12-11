<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { currentTransportConfig } from '@codestrike/contracts'
import { locale, t, toggleLocale } from '../i18n/index'
import { isAuthenticated, sessionUser } from '../api/session'
import { refreshUnreadCount, unreadCount as sharedUnreadCount } from '../api/unread-state'
import { currentTheme } from '../theme/index'
import ThemePickerSheet from './ThemePickerSheet.vue'

const props = defineProps<{ title: string; eyebrow?: string; back?: boolean; demo?: boolean }>()
const emit = defineEmits<{ (event: 'demo'): void }>()
const apiMode = currentTransportConfig().mode === 'api'
const themeSheetOpen = ref(false)

/**
 * The badge is a real unread count, so it exists only where the backend can
 * report one: API mode, an authenticated student and at least one unread item.
 * Mock mode keeps the deterministic Prototype Lab dot it has always shown.
 */
const showBadge = computed(
  () => apiMode && isAuthenticated() && sharedUnreadCount.value > 0,
)
const badgeText = computed(() =>
  sharedUnreadCount.value > 99 ? '99+' : String(sharedUnreadCount.value),
)
const notificationsAria = computed(() => {
  if (!apiMode) return t('header.notifications')
  if (!showBadge.value) return t('header.noUnreadAria')
  return t('header.unreadAria', { count: sharedUnreadCount.value })
})

/**
 * Page lifecycle hooks are not dispatched to child components, so the shared
 * header watches the page-visibility signals that are available to it: its own
 * mount (every page instantiates its own header), the app returning to the
 * foreground and any completed navigation.
 *
 * The navigation interceptors are global, so they are registered once per
 * bundle — and only in API mode, which leaves Mock behaviour and the Prototype
 * Lab flow untouched. `refreshUnreadCount` is throttled by the shared store, so
 * a burst of navigations costs at most one request.
 */
const INTERCEPTOR_FLAG = '__codestrikeUnreadNavigationRefresh'

function registerNavigationRefresh() {
  if (typeof uni === 'undefined' || typeof uni.addInterceptor !== 'function') return
  const globalScope = globalThis as unknown as Record<string, unknown>
  if (globalScope[INTERCEPTOR_FLAG] === true) return
  globalScope[INTERCEPTOR_FLAG] = true
  const refresh = () => {
    void refreshUnreadCount()
  }
  for (const api of ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack']) {
    try {
      uni.addInterceptor(api, { complete: refresh })
    } catch {
      // A platform without interception simply keeps the mount/app-show refreshes.
    }
  }
}

/** `uni.onAppShow` is an app-level hook, so it reaches a child component. */
type AppShowApi = {
  onAppShow?: (hook: () => void) => void
  offAppShow?: (hook: () => void) => void
}

const appShowHook = () => {
  void refreshUnreadCount()
}

onMounted(() => {
  if (!apiMode) return
  registerNavigationRefresh()
  const appApi = uni as unknown as AppShowApi
  if (typeof appApi.onAppShow === 'function') appApi.onAppShow(appShowHook)
  void refreshUnreadCount()
})

onUnmounted(() => {
  if (typeof uni === 'undefined') return
  const appApi = uni as unknown as AppShowApi
  if (typeof appApi.offAppShow === 'function') appApi.offAppShow(appShowHook)
})

if (apiMode) {
  // A sign-in, sign-out or account switch must never leave another account's
  // count on the badge.
  watch(sessionUser, () => {
    void refreshUnreadCount({ force: true })
  })
}

watch(
  [() => props.title, locale],
  ([nextTitle]) => {
    if (!nextTitle) return
    try {
      if (typeof uni !== 'undefined' && typeof uni.setNavigationBarTitle === 'function') {
        uni.setNavigationBarTitle({ title: nextTitle })
      }
    } catch {
      // Ignore outside page contexts.
    }
  },
  { immediate: true },
)

function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
}

function useHeaderTool() {
  if (props.demo) {
    emit('demo')
    return
  }
  if (apiMode) {
    const pages = getCurrentPages()
    if (pages[pages.length - 1]?.route === 'pages/notifications/index') return
    uni.navigateTo({ url: '/pages/notifications/index' })
    return
  }
  uni.showToast({ title: t('header.noNewNotifications'), icon: 'none' })
}
</script>

<template>
  <view class="header">
    <view class="header__rail">
      <button v-if="back" class="header__icon" :aria-label="t('header.goBack')" @click="goBack"><text class="header__back">‹</text></button>
      <view v-else class="header__mark"><text>CS</text></view>
      <view class="header__copy">
        <text v-if="eyebrow" class="header__eyebrow">{{ eyebrow }}</text>
        <text class="header__title">{{ title }}</text>
      </view>
      <button class="header__theme" :aria-label="t('theme.openPickerAria')" @click="themeSheetOpen = true">
        <view class="header__orb" aria-hidden="true">
          <view class="header__orb-top" :style="{ background: currentTheme.swatchPrimary }" />
          <view class="header__orb-bottom">
            <view class="header__orb-bl" :style="{ background: currentTheme.swatchContainer }" />
            <view class="header__orb-br" :style="{ background: currentTheme.swatchTertiary }" />
          </view>
        </view>
      </button>
      <button class="header__lang" :aria-label="t('common.switchLangAria')" @click="toggleLocale">
        <text>{{ t('common.switchLang') }}</text>
      </button>
      <button class="header__icon" :class="{ header__demo: demo }" :aria-label="demo ? t('header.openPrototypeLab') : notificationsAria" @click="useHeaderTool">
        <view v-if="demo" class="header__sliders" aria-hidden="true"><view /><view /><view /></view>
        <view v-else class="header__notification" aria-hidden="true">
          <view v-if="!apiMode" class="header__notification-dot" />
          <text v-else-if="showBadge" class="header__badge">{{ badgeText }}</text>
        </view>
      </button>
    </view>
  </view>
  <ThemePickerSheet :open="themeSheetOpen" @close="themeSheetOpen = false" />
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 18;
  padding: 12px 16px 12px;
  color: var(--m3-on-surface);
  background: var(--m3-header-bg);
  border-bottom: 1px solid var(--m3-outline-variant);
  -webkit-backdrop-filter: var(--cs-glass-blur);
  backdrop-filter: var(--cs-glass-blur);
}
.header__rail { display: flex; align-items: center; gap: 8px; max-width: 980px; margin: 0 auto; }
.header__copy { flex: 1; min-width: 0; padding-left: 2px; }
.header__mark,
.header__icon,
.header__lang,
.header__theme {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 1px solid var(--m3-outline-variant);
  border-radius: 999px;
  color: var(--m3-on-surface-soft);
  background: var(--m3-surface-container-low);
  line-height: 1;
}
.header__icon:active,
.header__lang:active,
.header__theme:active {
  border-radius: 14px;
}
.header__mark,
.header__icon,
.header__theme { width: 44px; flex: 0 0 auto; }
.header__lang {
  flex: 0 0 auto;
  min-width: 44px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 800;
  color: var(--m3-on-surface);
  background: var(--m3-surface-container-high);
  border-color: transparent;
}
.header__theme {
  background: var(--m3-surface-container-high);
  border-color: transparent;
}
.header__orb {
  width: 22px;
  height: 22px;
  overflow: hidden;
  border: 1.5px solid var(--m3-surface-container-lowest);
  border-radius: 999px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
}
.header__orb-top { width: 100%; height: 50%; }
.header__orb-bottom { display: flex; width: 100%; height: 50%; }
.header__orb-bl, .header__orb-br { flex: 1; height: 100%; }
.header__mark {
  color: var(--m3-on-tertiary);
  background: var(--m3-tertiary);
  border-color: transparent;
  border-radius: 15px;
  font-size: 13px;
  font-weight: 850;
  letter-spacing: 0.04em;
  box-shadow: var(--m3-shadow-soft);
}
.header__back { color: var(--m3-on-surface); font-size: 28px; line-height: 1; transform: translateY(-1px); }
.header__demo { color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-color: transparent; }
.header__sliders { position: relative; width: 21px; height: 18px; }
.header__sliders > view { position: absolute; left: 1px; width: 19px; height: 2px; background: currentColor; border-radius: 2px; }
.header__sliders > view:nth-child(1) { top: 2px; }
.header__sliders > view:nth-child(2) { top: 8px; }
.header__sliders > view:nth-child(3) { top: 14px; }
.header__sliders > view::after { content: ''; position: absolute; top: -2px; width: 6px; height: 6px; background: var(--m3-surface-container-lowest); border: 2px solid currentColor; border-radius: 50%; }
.header__sliders > view:nth-child(1)::after, .header__sliders > view:nth-child(3)::after { left: 3px; }
.header__sliders > view:nth-child(2)::after { right: 3px; }
.header__notification { position: relative; width: 17px; height: 18px; border: 2px solid currentColor; border-top-left-radius: 9px; border-top-right-radius: 9px; border-bottom: 0; }
.header__notification::after { content: ''; position: absolute; right: -4px; bottom: -3px; left: -4px; height: 2px; background: currentColor; border-radius: 2px; }
.header__notification-dot { position: absolute; top: -5px; right: -5px; width: 7px; height: 7px; background: var(--m3-primary); border: 2px solid var(--m3-surface-container-low); border-radius: 50%; }
.header__badge {
  position: absolute;
  top: -9px;
  right: -11px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  color: var(--m3-on-primary);
  background: var(--m3-primary);
  border: 2px solid var(--m3-surface-container-low);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.header__eyebrow {
  display: block;
  overflow: hidden;
  color: var(--m3-on-surface-variant);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header__title {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--m3-on-surface);
  font-size: 22px;
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.025em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 360px) {
  .header { padding-right: 10px; padding-left: 10px; }
  .header__rail { gap: 6px; }
  .header__theme { width: 40px; }
  .header__lang { min-width: 40px; padding: 0 9px; font-size: 12px; }
  .header__title { font-size: 19px; }
}
</style>

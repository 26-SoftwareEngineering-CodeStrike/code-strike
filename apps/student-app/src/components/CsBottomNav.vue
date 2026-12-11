<script setup lang="ts">
import { t, type MessageKey } from '../i18n/index'

defineProps<{ active: 'Competitions' | 'Teams' | 'Planner' | 'Me' }>()

const items: readonly { label: 'Competitions' | 'Teams' | 'Planner' | 'Me'; labelKey: MessageKey; icon: 'discover' | 'teams' | 'planner' | 'profile' }[] = [
  { label: 'Competitions', labelKey: 'nav.competitions', icon: 'discover' },
  { label: 'Teams', labelKey: 'nav.teams', icon: 'teams' },
  { label: 'Planner', labelKey: 'nav.planner', icon: 'planner' },
  { label: 'Me', labelKey: 'nav.me', icon: 'profile' },
]

function openItem(item: (typeof items)[number]['label']) {
  if (item === 'Competitions') return uni.reLaunch({ url: '/pages/index/index' })
  if (item === 'Teams') return uni.reLaunch({ url: '/pages/teams/index' })
  if (item === 'Planner') return uni.reLaunch({ url: '/pages/planner/index' })
  uni.reLaunch({ url: '/pages/profile/index' })
}
</script>

<template>
  <view class="nav-wrap">
    <view class="nav" role="navigation" :aria-label="t('nav.aria')">
      <button v-for="item in items" :key="item.label" class="nav__item" :class="{ 'nav__item--active': active === item.label }" :aria-label="t(item.labelKey)" @click="openItem(item.label)">
        <view class="nav__pill">
          <view class="nav__icon" :class="`nav__icon--${item.icon}`" aria-hidden="true">
            <template v-if="item.icon === 'discover'"><view class="discover__ring"><view class="discover__needle" /></view></template>
            <template v-else-if="item.icon === 'teams'"><view class="teams__head teams__head--one" /><view class="teams__head teams__head--two" /><view class="teams__body" /></template>
            <template v-else-if="item.icon === 'planner'"><view class="planner__frame"><view class="planner__top" /><view class="planner__dot planner__dot--one" /><view class="planner__dot planner__dot--two" /></view></template>
            <template v-else><view class="profile__head" /><view class="profile__body" /></template>
          </view>
        </view>
        <text class="nav__label">{{ t(item.labelKey) }}</text>
      </button>
    </view>
  </view>
</template>

<style scoped>
.nav-wrap {
  position: fixed;
  z-index: 20;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 0 14px 12px;
  padding-bottom: calc(12px + constant(safe-area-inset-bottom));
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
  pointer-events: none;
}
.nav {
  display: flex;
  align-items: center;
  max-width: 560px;
  margin: 0 auto;
  padding: 6px 12px;
  background: var(--m3-dock-bg);
  border: 1px solid var(--m3-outline-variant);
  border-radius: 28px;
  box-shadow: var(--cs-glass-highlight), var(--m3-shadow-dock);
  -webkit-backdrop-filter: var(--cs-glass-blur);
  backdrop-filter: var(--cs-glass-blur);
  pointer-events: auto;
}
.nav__item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 0;
  min-height: 54px;
  margin: 0;
  padding: 4px 2px 3px;
  overflow: visible;
  color: var(--m3-on-surface-variant);
  background: transparent;
  border-radius: 18px;
  font-size: 11px;
  font-weight: 650;
  line-height: 1.15;
}
.nav__pill {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 30px;
  border-radius: 999px;
  transition: width var(--m3-dur-spatial) var(--m3-spring-spatial), background-color var(--m3-dur-fast) var(--m3-spring-effects);
}
.nav__item--active {
  color: var(--m3-on-surface);
  font-weight: 800;
}
.nav__item--active .nav__pill {
  width: 56px;
  background: var(--m3-primary-container);
  color: var(--m3-on-primary-container);
  animation: m3IndicatorPop 320ms var(--m3-spring-spatial) both;
}
.nav__icon { position: relative; width: 26px; height: 24px; color: currentColor; }
.discover__ring { position: absolute; inset: 3px 5px 5px 3px; border: 2px solid currentColor; border-radius: 50%; }
.discover__needle { position: absolute; right: -5px; bottom: -3px; width: 8px; height: 2px; background: currentColor; border-radius: 2px; transform: rotate(45deg); transform-origin: center; }
.nav__icon--teams .teams__head { position: absolute; top: 4px; width: 7px; height: 7px; border: 2px solid currentColor; border-radius: 50%; }
.teams__head--one { left: 4px; }
.teams__head--two { right: 4px; }
.teams__body { position: absolute; right: 3px; bottom: 3px; left: 3px; height: 8px; border: 2px solid currentColor; border-bottom: 0; border-radius: 9px 9px 0 0; }
.planner__frame { position: absolute; inset: 2px 3px; border: 2px solid currentColor; border-radius: 6px; }
.planner__top { position: absolute; top: 4px; right: 0; left: 0; border-top: 2px solid currentColor; }
.planner__dot { position: absolute; top: 9px; width: 3px; height: 3px; background: currentColor; border-radius: 1.5px; }
.planner__dot--one { left: 4px; }
.planner__dot--two { right: 4px; }
.profile__head { position: absolute; top: 3px; left: 8px; width: 9px; height: 9px; border: 2px solid currentColor; border-radius: 50%; }
.profile__body { position: absolute; right: 4px; bottom: 3px; left: 4px; height: 8px; border: 2px solid currentColor; border-bottom: 0; border-radius: 10px 10px 0 0; }
.nav__label { overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 340px) {
  .nav-wrap { padding-right: 8px; padding-left: 8px; }
  .nav { padding: 5px 5px; }
  .nav__item--active .nav__pill { width: 46px; }
}
</style>

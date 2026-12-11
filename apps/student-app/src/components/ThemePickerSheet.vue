<script setup lang="ts">
import { t } from '../i18n/index'
import { THEME_PRESETS, currentTheme, setTheme, themeId, type ThemeId } from '../theme/index'

withDefaults(defineProps<{ open?: boolean; inline?: boolean }>(), { open: false, inline: false })
const emit = defineEmits<{ (event: 'close'): void }>()

function pick(id: ThemeId) {
  setTheme(id)
}
</script>

<template>
  <!-- Inline Expressive Swatch Strip (used inside Profile / Me card) -->
  <view v-if="inline" class="m3-theme-inline">
    <view class="m3-swatch-grid">
      <button
        v-for="preset in THEME_PRESETS"
        :key="preset.id"
        class="m3-swatch-tile"
        :class="{ 'm3-swatch-tile--active': themeId === preset.id }"
        :aria-label="t(preset.nameKey)"
        :aria-pressed="themeId === preset.id"
        @click="pick(preset.id)"
      >
        <view class="m3-orb" :class="{ 'm3-orb--active': themeId === preset.id }">
          <view class="m3-orb__top" :style="{ background: preset.swatchPrimary }" />
          <view class="m3-orb__bottom">
            <view class="m3-orb__bl" :style="{ background: preset.swatchContainer }" />
            <view class="m3-orb__br" :style="{ background: preset.swatchTertiary }" />
          </view>
          <view v-if="themeId === preset.id" class="m3-orb__check"><text>✓</text></view>
        </view>
        <text class="m3-swatch-tile__name">{{ t(preset.shortKey) }}</text>
      </button>
    </view>
    <text class="m3-theme-inline__meta">{{ t('theme.currentLabel', { name: t(currentTheme.nameKey) }) }} · {{ t(currentTheme.taglineKey) }}</text>
  </view>

  <!-- Modal Expressive Bottom Sheet (opened from CsHeader palette button on any page) -->
  <view v-else v-show="open" class="m3-theme-overlay">
    <button class="m3-theme-scrim m3-scrim-enter" :aria-label="t('theme.closeAria')" @click="emit('close')" />
    <view class="m3-theme-sheet m3-sheet-enter" role="dialog" :aria-label="t('theme.sheetTitle')">
      <view class="m3-sheet-handle" aria-hidden="true" />
      <view class="m3-theme-sheet__head">
        <view class="m3-theme-sheet__copy">
          <text class="m3-theme-sheet__title">{{ t('theme.sheetTitle') }}</text>
          <text class="m3-theme-sheet__sub">{{ t('theme.sheetCopy') }}</text>
        </view>
        <button class="m3-theme-sheet__close" :aria-label="t('theme.closeAria')" @click="emit('close')">×</button>
      </view>

      <view class="m3-theme-list">
        <button
          v-for="preset in THEME_PRESETS"
          :key="preset.id"
          class="m3-theme-row"
          :class="{ 'm3-theme-row--active': themeId === preset.id }"
          :aria-pressed="themeId === preset.id"
          @click="pick(preset.id)"
        >
          <view class="m3-orb m3-orb--row" :class="{ 'm3-orb--active': themeId === preset.id }">
            <view class="m3-orb__top" :style="{ background: preset.swatchPrimary }" />
            <view class="m3-orb__bottom">
              <view class="m3-orb__bl" :style="{ background: preset.swatchContainer }" />
              <view class="m3-orb__br" :style="{ background: preset.swatchTertiary }" />
            </view>
          </view>
          <view class="m3-theme-row__body">
            <text class="m3-theme-row__name">{{ t(preset.nameKey) }}</text>
            <text class="m3-theme-row__tag">{{ t(preset.taglineKey) }}</text>
          </view>
          <view v-if="themeId === preset.id" class="m3-theme-row__pill">
            <text>✓ {{ t('theme.activeBadge') }}</text>
          </view>
          <view v-else class="m3-theme-row__dots" aria-hidden="true">
            <view class="m3-dot" :style="{ background: preset.swatchPrimary }" />
            <view class="m3-dot" :style="{ background: preset.swatchTertiary }" />
          </view>
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped>
/* Inline Swatch Grid */
.m3-theme-inline { margin-top: 14px; }
.m3-swatch-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.m3-swatch-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  min-height: 78px;
  margin: 0;
  padding: 10px 4px 8px;
  background: var(--m3-surface-container);
  border: 1.5px solid transparent;
  border-radius: 18px;
  transition: transform var(--m3-dur-spatial) var(--m3-spring-spatial), border-radius var(--m3-dur-spatial) var(--m3-spring-spatial), background-color var(--m3-dur-fast) var(--m3-spring-effects), border-color var(--m3-dur-fast) var(--m3-spring-effects);
}
.m3-swatch-tile--active {
  background: var(--m3-primary-container);
  border-color: var(--m3-primary);
  border-radius: 22px;
}
.m3-swatch-tile__name {
  display: block;
  width: 100%;
  overflow: hidden;
  text-align: center;
  color: var(--m3-on-surface-soft);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.m3-swatch-tile--active .m3-swatch-tile__name { color: var(--m3-on-primary-container); font-weight: 800; }
.m3-theme-inline__meta {
  display: block;
  margin-top: 10px;
  color: var(--m3-on-surface-variant);
  font-size: 13px;
  line-height: 1.45;
}

/* Signature M3 Expressive 3-Tone Split Orb with Shape Morph */
.m3-orb {
  position: relative;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  overflow: hidden;
  border: 2px solid var(--m3-surface-container-lowest);
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.10);
  transition: border-radius var(--m3-dur-spatial) var(--m3-spring-spatial), transform var(--m3-dur-spatial) var(--m3-spring-spatial);
}
.m3-orb--row { width: 42px; height: 42px; }
.m3-orb--active { border-radius: 14px; transform: scale(1.06); }
.m3-orb__top { width: 100%; height: 50%; }
.m3-orb__bottom { display: flex; width: 100%; height: 50%; }
.m3-orb__bl, .m3-orb__br { flex: 1; height: 100%; }
.m3-orb__check {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.24);
  color: #ffffff;
  font-size: 16px;
  font-weight: 800;
}

/* Bottom Sheet Overlay */
.m3-theme-overlay {
  position: fixed;
  z-index: 60;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.m3-theme-scrim {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  min-height: 100%;
  margin: 0;
  padding: 0;
  background: var(--m3-scrim);
  border-radius: 0;
}
.m3-theme-sheet {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 640px;
  max-height: 82vh;
  overflow: auto;
  padding: 12px 18px 22px;
  padding-bottom: calc(22px + constant(safe-area-inset-bottom));
  padding-bottom: calc(22px + env(safe-area-inset-bottom));
  background: var(--m3-sheet-bg);
  border-top: 1px solid var(--m3-outline-variant);
  border-radius: 28px 28px 0 0;
  box-shadow: 0 -14px 40px rgba(0, 0, 0, 0.16);
}
.m3-sheet-handle {
  width: 38px;
  height: 4px;
  margin: 0 auto 14px;
  background: var(--m3-outline);
  border-radius: 999px;
  opacity: 0.7;
}
.m3-theme-sheet__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.m3-theme-sheet__copy { flex: 1; min-width: 0; }
.m3-theme-sheet__title,
.m3-theme-sheet__sub { display: block; }
.m3-theme-sheet__title {
  color: var(--m3-on-surface);
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.2;
}
.m3-theme-sheet__sub {
  margin-top: 4px;
  color: var(--m3-on-surface-variant);
  font-size: 13px;
  line-height: 1.45;
}
.m3-theme-sheet__close {
  width: 44px;
  height: 44px;
  min-height: 44px;
  flex: 0 0 auto;
  margin: 0;
  padding: 0;
  color: var(--m3-on-surface-soft);
  background: var(--m3-surface-container-high);
  border-radius: 999px;
  font-size: 24px;
  line-height: 1;
}
.m3-theme-sheet__close:active { border-radius: 14px; }

/* M3 Expressive Grouped List for 5 Theme Rows */
.m3-theme-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.m3-theme-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 13px;
  width: 100%;
  min-height: 68px;
  margin: 0;
  padding: 12px 14px;
  text-align: left;
  background: var(--m3-surface-container-low);
  border: 1.5px solid var(--m3-outline-variant);
  border-radius: 10px;
  transition: transform var(--m3-dur-spatial) var(--m3-spring-spatial), border-radius var(--m3-dur-spatial) var(--m3-spring-spatial), background-color var(--m3-dur-fast) var(--m3-spring-effects), border-color var(--m3-dur-fast) var(--m3-spring-effects);
}
.m3-theme-row:first-child { border-radius: 22px 22px 10px 10px; }
.m3-theme-row:last-child { border-radius: 10px 10px 22px 22px; }
.m3-theme-row--active,
.m3-theme-row--active:first-child,
.m3-theme-row--active:last-child {
  background: var(--m3-primary-container);
  border-color: var(--m3-primary);
  border-radius: 22px;
}
.m3-theme-row__body { flex: 1; min-width: 0; }
.m3-theme-row__name,
.m3-theme-row__tag { display: block; }
.m3-theme-row__name {
  color: var(--m3-on-surface);
  font-size: 16px;
  font-weight: 800;
  line-height: 1.25;
}
.m3-theme-row--active .m3-theme-row__name { color: var(--m3-on-primary-container); }
.m3-theme-row__tag {
  margin-top: 2px;
  color: var(--m3-on-surface-variant);
  font-size: 13px;
  line-height: 1.35;
}
.m3-theme-row--active .m3-theme-row__tag { color: var(--m3-on-primary-container); opacity: 0.85; }
.m3-theme-row__pill {
  flex: 0 0 auto;
  padding: 5px 11px;
  color: var(--m3-on-primary);
  background: var(--m3-primary);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.2;
}
.m3-theme-row__dots {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
}
.m3-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
}

@media (max-width: 380px) {
  .m3-swatch-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>

import { computed, ref } from 'vue'
import type { MessageKey } from '../i18n/index'

export type ThemeId = 'cobalt' | 'matcha' | 'terracotta' | 'berry' | 'ocean'

export interface ThemePreset {
  readonly id: ThemeId
  readonly nameKey: MessageKey
  readonly shortKey: MessageKey
  readonly taglineKey: MessageKey
  readonly swatchPrimary: string
  readonly swatchContainer: string
  readonly swatchTertiary: string
  readonly swatchSurface: string
}

export const DEFAULT_THEME_ID: ThemeId = 'cobalt'
export const THEME_STORAGE_KEY = 'codestrike.student.theme'

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'cobalt',
    nameKey: 'theme.cobalt.name',
    shortKey: 'theme.cobalt.short',
    taglineKey: 'theme.cobalt.tagline',
    swatchPrimary: '#2563EB',
    swatchContainer: '#DBE6FF',
    swatchTertiary: '#C9F43D',
    swatchSurface: '#F4F7FE',
  },
  {
    id: 'matcha',
    nameKey: 'theme.matcha.name',
    shortKey: 'theme.matcha.short',
    taglineKey: 'theme.matcha.tagline',
    swatchPrimary: '#2B6A49',
    swatchContainer: '#BFEFD0',
    swatchTertiary: '#D9E776',
    swatchSurface: '#F3F8F4',
  },
  {
    id: 'terracotta',
    nameKey: 'theme.terracotta.name',
    shortKey: 'theme.terracotta.short',
    taglineKey: 'theme.terracotta.tagline',
    swatchPrimary: '#C04A21',
    swatchContainer: '#FFDBCE',
    swatchTertiary: '#F6C84C',
    swatchSurface: '#FDF6F2',
  },
  {
    id: 'berry',
    nameKey: 'theme.berry.name',
    shortKey: 'theme.berry.short',
    taglineKey: 'theme.berry.tagline',
    swatchPrimary: '#6746A8',
    swatchContainer: '#E9DDFF',
    swatchTertiary: '#F7A1C4',
    swatchSurface: '#F8F4FD',
  },
  {
    id: 'ocean',
    nameKey: 'theme.ocean.name',
    shortKey: 'theme.ocean.short',
    taglineKey: 'theme.ocean.tagline',
    swatchPrimary: '#0E6F77',
    swatchContainer: '#B7EEF2',
    swatchTertiary: '#7CE2B8',
    swatchSurface: '#F2F9FA',
  },
] as const

const VALID_THEME_IDS = new Set<string>(THEME_PRESETS.map((preset) => preset.id))

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value)
}

function readStoredTheme(): ThemeId {
  try {
    if (typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
      const stored = uni.getStorageSync(THEME_STORAGE_KEY)
      if (isValidThemeId(stored)) return stored
    }
  } catch {
    // Ignore storage failures in non-runtime environments.
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(THEME_STORAGE_KEY)
      if (isValidThemeId(stored)) return stored
    }
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  return DEFAULT_THEME_ID
}

function writeStoredTheme(next: ThemeId) {
  try {
    if (typeof uni !== 'undefined' && typeof uni.setStorageSync === 'function') {
      uni.setStorageSync(THEME_STORAGE_KEY, next)
    }
  } catch {
    // Ignore storage failures in non-runtime environments.
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    }
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

function syncDocumentTheme(next: ThemeId) {
  try {
    if (typeof document === 'undefined' || !document.documentElement) return
    const root = document.documentElement
    root.dataset.theme = next
    for (const preset of THEME_PRESETS) {
      root.classList.remove(`theme--${preset.id}`)
    }
    root.classList.add(`theme--${next}`)
  } catch {
    // Ignore outside browser runtimes (e.g. mp-weixin, Node).
  }
}

export const themeId = ref<ThemeId>(readStoredTheme())
syncDocumentTheme(themeId.value)

export const themeClass = computed(() => `theme--${themeId.value}`)

export const currentTheme = computed(
  () => THEME_PRESETS.find((preset) => preset.id === themeId.value) ?? THEME_PRESETS[0],
)

export function setTheme(next: ThemeId) {
  const safe = isValidThemeId(next) ? next : DEFAULT_THEME_ID
  themeId.value = safe
  writeStoredTheme(safe)
  syncDocumentTheme(safe)
}

export function initTheme() {
  const stored = readStoredTheme()
  themeId.value = stored
  syncDocumentTheme(stored)
}

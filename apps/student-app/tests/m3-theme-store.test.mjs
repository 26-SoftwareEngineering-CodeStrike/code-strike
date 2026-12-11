import assert from 'node:assert/strict'
import test from 'node:test'
import { setLocale, t } from '../src/i18n/index.ts'
import {
  DEFAULT_THEME_ID,
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  currentTheme,
  initTheme,
  isValidThemeId,
  setTheme,
  themeClass,
  themeId,
} from '../src/theme/index.ts'

test('M3 Expressive theme store defaults to cobalt, switches all 5 palettes with persistence, and translates in en/zh-CN', () => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
  }

  try {
    setTheme(DEFAULT_THEME_ID)
    assert.equal(themeId.value, 'cobalt')
    assert.equal(themeClass.value, 'theme--cobalt')
    assert.equal(THEME_PRESETS.length, 5)

    for (const preset of THEME_PRESETS) {
      assert.equal(isValidThemeId(preset.id), true)
      setTheme(preset.id)
      assert.equal(themeId.value, preset.id)
      assert.equal(themeClass.value, `theme--${preset.id}`)
      assert.equal(currentTheme.value.id, preset.id)
      assert.equal(storage.get(THEME_STORAGE_KEY), preset.id)

      setLocale('en')
      assert.ok(t(preset.nameKey).length > 0)
      assert.ok(t(preset.shortKey).length > 0)
      assert.ok(t(preset.taglineKey).length > 0)

      setLocale('zh-CN')
      assert.ok(t(preset.nameKey).length > 0)
      assert.ok(t(preset.shortKey).length > 0)
      assert.ok(t(preset.taglineKey).length > 0)
    }

    // Persistence restore via initTheme()
    storage.set(THEME_STORAGE_KEY, 'matcha')
    initTheme()
    assert.equal(themeId.value, 'matcha')
    assert.equal(themeClass.value, 'theme--matcha')

    // Invalid stored value falls back safely to default cobalt
    storage.set(THEME_STORAGE_KEY, 'nonexistent-theme')
    initTheme()
    assert.equal(themeId.value, 'cobalt')
    assert.equal(isValidThemeId('nonexistent-theme'), false)
  } finally {
    setLocale('en')
    setTheme(DEFAULT_THEME_ID)
    delete globalThis.uni
  }
})

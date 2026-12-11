<script lang="ts">
import pagesJson from '../../pages.json'

/** The parts of `pages.json` this module reads. */
interface PagesManifest {
  pages: { path: string }[]
  tabBar?: { list?: { pagePath: string }[] }
}

const manifest = pagesJson as unknown as PagesManifest

/**
 * An allowlist, not a blocklist: a destination is acceptable only when it is a
 * route `pages.json` actually registers. Everything else — an unknown screen, a
 * traversal, an external or protocol-relative URL — is refused, so a crafted
 * `?redirect=` can never steer a freshly signed-in student off the app.
 */
const ROUTE_ALLOWLIST: ReadonlySet<string> = new Set(manifest.pages.map((page) => page.path))

/** tabBar pages, where `uni.switchTab` is the only correct navigation API. */
const TABBAR_ROUTES: ReadonlySet<string> = new Set(
  (manifest.tabBar?.list ?? []).map((item) => item.pagePath),
)

/** Returning to the sign-in page would loop, so it is never a destination. */
const LOGIN_ROUTE = 'pages/auth/login'

/** Route segments carry no dots, which also rules out every `..` traversal. */
const SAFE_PATH = /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/
const SAFE_KEY = /^[A-Za-z0-9_]{1,32}$/
const SAFE_VALUE = /^[A-Za-z0-9_.~-]{0,128}$/

/**
 * Validates a `?redirect=` value and returns the rebuilt destination, or `null`
 * when it must be refused.
 *
 * The value is decoded once and then re-checked, so `%2e%2e`, `%2f` and
 * double-encoded forms all fail. The result is rebuilt from the allowlisted
 * route and a re-validated query rather than echoing the caller's string.
 */
export function resolveSafeRedirect(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const candidate = raw.trim()
  if (!candidate || candidate.length > 512) return null

  let decoded: string
  try {
    decoded = decodeURIComponent(candidate)
  } catch {
    return null
  }
  // A percent sign surviving one decode means the value was encoded twice.
  if (decoded.includes('%')) return null
  // An absolute, scheme-relative or non-path URL is never an app route.
  if (decoded.startsWith('//') || !decoded.startsWith('/')) return null
  if (decoded.includes('\\')) return null
  // A control character can smuggle a second line past a naive check.
  for (const character of decoded) {
    const code = character.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return null
  }

  const separator = decoded.indexOf('?')
  const path = separator === -1 ? decoded : decoded.slice(0, separator)
  const query = separator === -1 ? '' : decoded.slice(separator + 1)
  if (!SAFE_PATH.test(path)) return null
  const route = path.slice(1)
  if (!ROUTE_ALLOWLIST.has(route) || route === LOGIN_ROUTE) return null

  const pairs: string[] = []
  if (query) {
    for (const part of query.split('&')) {
      if (!part) return null
      const equals = part.indexOf('=')
      const key = equals === -1 ? part : part.slice(0, equals)
      const value = equals === -1 ? '' : part.slice(equals + 1)
      if (!SAFE_KEY.test(key)) return null
      if (value.includes('..') || !SAFE_VALUE.test(value)) return null
      pairs.push(equals === -1 ? key : `${key}=${value}`)
    }
  }
  return pairs.length > 0 ? `/${route}?${pairs.join('&')}` : `/${route}`
}

/**
 * Navigates to a validated destination. Returns `false` when the value was
 * refused, so the caller can fall back to its own default.
 */
export function navigateToSafeRedirect(raw: unknown): boolean {
  const target = resolveSafeRedirect(raw)
  if (!target) return false
  const separator = target.indexOf('?')
  const route = (separator === -1 ? target : target.slice(0, separator)).slice(1)
  if (TABBAR_ROUTES.has(route)) {
    // `switchTab` drops the query string, so a destination that carries one is
    // refused instead of being silently changed.
    if (separator !== -1) return false
    uni.switchTab({ url: `/${route}` })
    return true
  }
  uni.reLaunch({ url: target })
  return true
}

/** The sign-in URL that returns the student to `target` once signed in. */
export function buildSignInUrl(target: string): string {
  const safe = resolveSafeRedirect(target)
  if (!safe) return '/pages/auth/login'
  return `/pages/auth/login?redirect=${encodeURIComponent(safe)}`
}
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { sessionUser } from '../../api/session'
import { t } from '../../i18n/index'
import { themeClass } from '../../theme/index'
import CsHeader from '../../components/CsHeader.vue'

const api = createStudentApiClient()
const username = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const errorTitle = ref('')
const errorMessage = ref('')
const fieldError = ref('')
const backRequested = ref(false)
const redirectRaw = ref('')

const hasDestination = computed(
  () => backRequested.value || resolveSafeRedirect(redirectRaw.value) !== null,
)

onLoad((options) => {
  const query = (options ?? {}) as Record<string, string | undefined>
  backRequested.value = query.back === '1' || query.back === 'true'
  redirectRaw.value = typeof query.redirect === 'string' ? query.redirect : ''
})

/** Leaves the sign-in page the way the caller asked, never to an unsafe URL. */
function leaveSignIn() {
  if (backRequested.value) {
    if (getCurrentPages().length > 1) {
      uni.navigateBack()
      return
    }
    uni.reLaunch({ url: '/pages/profile/index' })
    return
  }
  if (navigateToSafeRedirect(redirectRaw.value)) return
  uni.reLaunch({ url: '/pages/profile/index' })
}

async function signIn() {
  if (submitting.value) return
  const name = username.value.trim()
  if (!name) {
    fieldError.value = t('login.usernameRequired')
    return
  }
  if (!password.value) {
    fieldError.value = t('login.passwordRequired')
    return
  }
  fieldError.value = ''
  errorTitle.value = ''
  errorMessage.value = ''
  submitting.value = true
  try {
    await api.login({ username: name, password: password.value })
    password.value = ''
    leaveSignIn()
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    submitting.value = false
  }
}

function openRegister() {
  uni.navigateTo({ url: '/pages/auth/register' })
}

function openRecover() {
  uni.navigateTo({ url: '/pages/auth/recover' })
}

function openProfile() {
  leaveSignIn()
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('login.eyebrow')" :title="t('login.title')" />
    <view class="content">
      <view class="intro">
        <text class="intro__title">{{ t('login.introTitle') }}</text>
        <text class="intro__copy">{{ t('login.introCopy') }}</text>
      </view>

      <view v-if="sessionUser" class="notice notice--ready">
        <text class="notice__title">{{ t('login.alreadyTitle') }}</text>
        <text class="notice__copy">{{ t('login.alreadyCopy', { username: sessionUser.username }) }}</text>
        <button class="secondary" @click="openProfile">{{ hasDestination ? t('login.continue') : t('login.openProfile') }}</button>
      </view>

      <view class="form-card">
        <text class="form-heading">{{ t('login.formHeading') }}</text>
        <text class="label">{{ t('login.username') }}</text>
        <input v-model="username" class="input" maxlength="64" :placeholder="t('login.usernamePlaceholder')" />
        <text class="hint">{{ t('login.hint') }}</text>
        <text class="label field">{{ t('login.password') }}</text>
        <view class="pw-field">
          <input v-model="password" class="pw-field__input" :password="!showPassword" maxlength="128" :placeholder="t('login.passwordPlaceholder')" />
          <button class="pw-field__toggle" type="button" :aria-label="showPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showPassword = !showPassword">{{ showPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
        </view>
        <view class="recover-row">
          <button class="link" @click="openRecover">{{ t('login.forgotPassword') }}</button>
        </view>
        <text v-if="fieldError" class="field-error">{{ fieldError }}</text>
        <button class="primary" :disabled="submitting" @click="signIn">{{ submitting ? t('login.signingIn') : t('common.signIn') }}</button>
        <view class="switch-row">
          <text class="switch-row__copy">{{ t('login.newTo') }}</text>
          <button class="link" @click="openRegister">{{ t('login.createAccount') }}</button>
        </view>
      </view>

      <view v-if="errorMessage" class="feedback">
        <text class="feedback__title">{{ errorTitle || t('login.failed') }}</text>
        <text class="feedback__copy">{{ errorMessage }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.content { max-width: 560px; margin: 0 auto; padding: 20px 16px 40px; }
.intro__title, .intro__copy, .form-heading, .label, .hint, .field-error, .feedback__title, .feedback__copy, .notice__title, .notice__copy { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 28px; font-weight: 850; line-height: 1.18; letter-spacing: -0.025em; }
.intro__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.notice { margin-top: 14px; padding: 16px 18px; color: var(--m3-on-success-container); background: var(--m3-success-container); border: 1px solid var(--m3-success-border); border-radius: 22px; }
.notice__title { font-size: 15px; font-weight: 800; }
.notice__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.form-card { margin-top: 16px; padding: 22px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 28px; box-shadow: var(--m3-shadow-soft); }
.form-heading { margin-bottom: 16px; color: var(--m3-on-surface); font-size: 21px; font-weight: 850; letter-spacing: -0.02em; }
.label { color: var(--m3-on-surface-soft); font-size: 13px; font-weight: 750; }
.field { margin-top: 18px; }
.input { width: 100%; min-height: 48px; margin-top: 7px; padding: 12px 14px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1.5px solid transparent; border-radius: 16px; font-size: 15px; }
.input:focus { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.pw-field { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 48px; margin-top: 7px; padding: 2px 4px 2px 14px; background: var(--m3-surface-container); border: 1.5px solid transparent; border-radius: 16px; }
.pw-field:focus-within { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.pw-field__input { flex: 1; min-width: 0; height: 44px; color: var(--m3-on-surface); background: transparent; font-size: 15px; }
.pw-field__toggle { flex: 0 0 auto; min-height: 44px; margin: 0; padding: 0 12px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 12px; font-size: 12px; font-weight: 800; }
.hint { margin-top: 7px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.field-error { margin-top: 10px; color: var(--m3-danger); font-size: 13px; font-weight: 700; line-height: 1.4; }
.primary { width: 100%; min-height: 50px; margin: 20px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 800; box-shadow: 0 6px 18px var(--m3-focus-ring); }
.primary:active, .secondary:active { border-radius: 16px; }
.primary[disabled] { opacity: 0.55; }
.secondary { min-height: 44px; margin: 12px 0 0; padding: 0 18px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 999px; font-size: 14px; font-weight: 800; }
.switch-row { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 18px; }
.recover-row { display: flex; justify-content: flex-end; margin-top: 6px; }
.switch-row__copy { color: var(--m3-on-surface-variant); font-size: 13px; }
.link { min-height: 44px; margin: 0; padding: 0 8px; color: var(--m3-primary); background: transparent; font-size: 13px; font-weight: 800; }
.feedback { margin-top: 14px; padding: 16px 18px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; }
.feedback__title { font-size: 15px; font-weight: 800; }
.feedback__copy { margin-top: 4px; font-size: 14px; line-height: 1.5; }
@media (min-width: 680px) { .content { padding: 28px 40px 48px; } }
</style>

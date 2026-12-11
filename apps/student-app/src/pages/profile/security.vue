<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, onUnmounted, ref } from 'vue'
import { ApiError } from '@codestrike/contracts/http'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { clearSession, sessionUser } from '../../api/session'
import { t } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i
const CODE_PATTERN = /^\d{6}$/

const api = createStudentApiClient()
const loading = ref(true)
const loadErrorTitle = ref('')
const loadErrorMessage = ref('')

// Change password state
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showCurrentPassword = ref(false)
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)
const changingPassword = ref(false)
const passwordErrorTitle = ref('')
const passwordErrorMessage = ref('')
const passwordNotice = ref('')
const passwordChangedDone = ref(false)

// Email binding & verification state
const email = ref('')
const code = ref('')
const sendingCode = ref(false)
const verifyingEmail = ref(false)
const cooldownSeconds = ref(0)
const emailNotice = ref('')
const emailNoticeKind = ref<'success' | 'warn' | 'error' | ''>('')
const emailNoticeTitle = ref('')

let cooldownTimer: ReturnType<typeof setInterval> | null = null
let redirectTimer: ReturnType<typeof setTimeout> | null = null

const signedIn = computed(() => sessionUser.value !== null)
const apiMode = computed(() => api.community !== null)
const verifiedEmail = computed(() => sessionUser.value?.email ?? null)

onShow(load)
onUnmounted(() => {
  if (cooldownTimer) clearInterval(cooldownTimer)
  if (redirectTimer) clearTimeout(redirectTimer)
})

async function load() {
  loading.value = true
  loadErrorTitle.value = ''
  loadErrorMessage.value = ''
  try {
    if (!apiMode.value) return
    const user = await api.restoreSession()
    if (user?.email && !email.value) {
      email.value = user.email
    }
  } catch (error) {
    const panel = toStatePanel(error)
    loadErrorTitle.value = panel.title
    loadErrorMessage.value = panel.message
  } finally {
    loading.value = false
  }
}

function startCooldown() {
  if (cooldownTimer) clearInterval(cooldownTimer)
  cooldownSeconds.value = 60
  cooldownTimer = setInterval(() => {
    if (cooldownSeconds.value <= 1) {
      cooldownSeconds.value = 0
      if (cooldownTimer) {
        clearInterval(cooldownTimer)
        cooldownTimer = null
      }
      return
    }
    cooldownSeconds.value -= 1
  }, 1000)
}

async function submitPasswordChange() {
  if (changingPassword.value) return
  passwordErrorTitle.value = ''
  passwordErrorMessage.value = ''
  passwordNotice.value = ''

  if (!currentPassword.value) {
    passwordErrorMessage.value = t('security.errCurrentRequired')
    return
  }
  if (newPassword.value.length < 10) {
    passwordErrorMessage.value = t('security.errPasswordLength')
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordErrorMessage.value = t('security.errPasswordMismatch')
    return
  }

  changingPassword.value = true
  try {
    await api.changePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    })
    clearSession()
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    passwordChangedDone.value = true
    passwordNotice.value = t('security.passwordChanged')
    redirectTimer = setTimeout(() => {
      uni.reLaunch({ url: '/pages/auth/login' })
    }, 1200)
  } catch (error) {
    const panel = toStatePanel(error)
    passwordErrorTitle.value = panel.title
    passwordErrorMessage.value = panel.message
  } finally {
    changingPassword.value = false
  }
}

async function sendEmailCode() {
  if (sendingCode.value || cooldownSeconds.value > 0) return
  emailNotice.value = ''
  emailNoticeTitle.value = ''
  emailNoticeKind.value = ''

  const normalized = email.value.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(normalized)) {
    emailNoticeKind.value = 'error'
    emailNotice.value = t('security.errInvalidEmail')
    return
  }

  sendingCode.value = true
  try {
    await api.requestEmailCode({ email: normalized })
    email.value = normalized
    emailNoticeKind.value = 'success'
    emailNotice.value = t('security.codeSent')
    startCooldown()
  } catch (error) {
    const panel = toStatePanel(error)
    emailNoticeTitle.value = panel.title
    emailNotice.value = panel.message
    emailNoticeKind.value =
      error instanceof ApiError && error.code === 'EMAIL_UNAVAILABLE' ? 'warn' : 'error'
  } finally {
    sendingCode.value = false
  }
}

async function submitEmailVerify() {
  if (verifyingEmail.value) return
  emailNotice.value = ''
  emailNoticeTitle.value = ''
  emailNoticeKind.value = ''

  const normalized = email.value.trim().toLowerCase()
  const trimmedCode = code.value.trim()
  if (!EMAIL_PATTERN.test(normalized)) {
    emailNoticeKind.value = 'error'
    emailNotice.value = t('security.errInvalidEmail')
    return
  }
  if (!CODE_PATTERN.test(trimmedCode)) {
    emailNoticeKind.value = 'error'
    emailNotice.value = t('security.errInvalidCode')
    return
  }

  verifyingEmail.value = true
  try {
    await api.verifyEmail({ email: normalized, code: trimmedCode })
    code.value = ''
    emailNoticeKind.value = 'success'
    emailNotice.value = t('security.emailVerified')
  } catch (error) {
    const panel = toStatePanel(error)
    emailNoticeTitle.value = panel.title
    emailNotice.value = panel.message
    emailNoticeKind.value = 'error'
  } finally {
    verifyingEmail.value = false
  }
}

function goLogin() {
  if (redirectTimer) clearTimeout(redirectTimer)
  uni.reLaunch({ url: '/pages/auth/login' })
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('security.eyebrow')" :title="t('security.title')" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('security.loadingTitle')" :message="t('security.loadingMsg')" />
      <StatePanel v-else-if="!apiMode" :title="t('security.title')" :message="t('security.apiRequired')" />
      <StatePanel v-else-if="loadErrorMessage" :title="loadErrorTitle || t('common.somethingWrong')" :message="loadErrorMessage" :action-label="t('common.tryAgain')" @action="load" />

      <view v-else-if="passwordChangedDone" class="feedback success">
        <text class="feedback__title">{{ t('security.passwordHeading') }}</text>
        <text class="feedback__copy">{{ passwordNotice }}</text>
        <button class="primary action-gap" @click="goLogin">{{ t('security.goToSignIn') }}</button>
      </view>

      <StatePanel v-else-if="!signedIn" :title="t('security.signInTitle')" :message="t('security.signInMsg')" :action-label="t('common.signIn')" @action="goLogin" />

      <template v-else>
        <!-- Section 1: Change Password -->
        <view class="form-card">
          <text class="form-heading">{{ t('security.passwordHeading') }}</text>
          <text class="copy">{{ t('security.passwordCopy') }}</text>

          <text class="label field">{{ t('security.currentPassword') }}</text>
          <view class="pw-field">
            <input v-model="currentPassword" class="pw-field__input" :password="!showCurrentPassword" maxlength="128" :placeholder="t('security.currentPasswordPlaceholder')" />
            <button class="pw-field__toggle" type="button" :aria-label="showCurrentPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showCurrentPassword = !showCurrentPassword">{{ showCurrentPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
          </view>

          <text class="label field">{{ t('security.newPassword') }}</text>
          <view class="pw-field">
            <input v-model="newPassword" class="pw-field__input" :password="!showNewPassword" maxlength="128" :placeholder="t('security.newPasswordPlaceholder')" />
            <button class="pw-field__toggle" type="button" :aria-label="showNewPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showNewPassword = !showNewPassword">{{ showNewPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
          </view>

          <text class="label field">{{ t('security.confirmPassword') }}</text>
          <view class="pw-field">
            <input v-model="confirmPassword" class="pw-field__input" :password="!showConfirmPassword" maxlength="128" :placeholder="t('security.confirmPasswordPlaceholder')" />
            <button class="pw-field__toggle" type="button" :aria-label="showConfirmPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showConfirmPassword = !showConfirmPassword">{{ showConfirmPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
          </view>

          <view v-if="passwordErrorMessage" class="feedback">
            <text v-if="passwordErrorTitle" class="feedback__title">{{ passwordErrorTitle }}</text>
            <text class="feedback__copy">{{ passwordErrorMessage }}</text>
          </view>

          <button class="primary action-gap" :disabled="changingPassword" @click="submitPasswordChange">
            {{ changingPassword ? t('security.updating') : t('security.updatePassword') }}
          </button>
        </view>

        <!-- Section 2: Email Binding & Verification -->
        <view class="form-card">
          <view class="section-head">
            <text class="form-heading no-margin">{{ t('security.emailHeading') }}</text>
            <text class="status-pill" :class="verifiedEmail ? 'status-pill--verified' : 'status-pill--unbound'">
              {{ verifiedEmail ? t('security.emailBoundBadge') : t('security.emailUnboundBadge') }}
            </text>
          </view>
          <text class="copy">{{ t('security.emailCopy') }}</text>
          <view class="status-box" :class="{ 'status-box--verified': Boolean(verifiedEmail) }">
            <text class="status-box__copy">
              {{ verifiedEmail ? t('security.emailBoundValue', { email: verifiedEmail }) : t('security.emailUnboundValue') }}
            </text>
          </view>

          <text class="label field">{{ t('security.emailLabel') }}</text>
          <input v-model="email" class="input" maxlength="254" :placeholder="t('security.emailPlaceholder')" />

          <button class="secondary action-gap" :disabled="sendingCode || cooldownSeconds > 0" @click="sendEmailCode">
            {{ sendingCode ? t('security.sendingCode') : cooldownSeconds > 0 ? t('security.resendIn', { seconds: cooldownSeconds }) : t('security.sendCode') }}
          </button>

          <text class="label field">{{ t('security.codeLabel') }}</text>
          <input v-model="code" class="input" type="number" maxlength="6" :placeholder="t('security.codePlaceholder')" />

          <view
            v-if="emailNotice"
            class="feedback"
            :class="{
              success: emailNoticeKind === 'success',
              warn: emailNoticeKind === 'warn',
            }"
          >
            <text v-if="emailNoticeTitle" class="feedback__title">{{ emailNoticeTitle }}</text>
            <text class="feedback__copy">{{ emailNotice }}</text>
          </view>

          <button class="primary action-gap" :disabled="verifyingEmail" @click="submitEmailVerify">
            {{ verifyingEmail ? t('security.verifying') : t('security.verifyEmail') }}
          </button>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped>
.content { max-width: 600px; margin: 0 auto; padding: 20px 16px 48px; }
.form-heading,.copy,.label,.feedback__title,.feedback__copy,.status-box__copy { display: block; }
.form-card { margin-top: 14px; padding: 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.form-card:first-child { margin-top: 0; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.form-heading { margin-bottom: 8px; color: var(--m3-on-surface); font-size: 20px; font-weight: 750; }
.no-margin { margin-bottom: 0; }
.copy { color: var(--m3-on-surface-variant); font-size: 14px; line-height: 1.5; }
.status-pill { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 750; }
.status-pill--verified { color: var(--m3-on-success-container); background: var(--m3-success-container); border: 1px solid var(--m3-success-border); }
.status-pill--unbound { color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); }
.status-box { margin-top: 12px; padding: 11px 13px; background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; }
.status-box--verified { background: var(--m3-success-container); border-color: var(--m3-success-border); }
.status-box__copy { color: var(--m3-on-surface-soft); font-size: 13px; font-weight: 600; line-height: 1.45; }
.label { color: var(--m3-on-surface-soft); font-size: 14px; font-weight: 700; }
.field { margin-top: 16px; }
.input { width: 100%; min-height: 46px; margin-top: 7px; padding: 12px 13px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; font-size: 15px; box-sizing: border-box; }
.pw-field { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 46px; margin-top: 7px; padding: 2px 4px 2px 13px; background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; }
.pw-field:focus-within { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.pw-field__input { flex: 1; min-width: 0; height: 44px; color: var(--m3-on-surface); background: transparent; font-size: 15px; }
.pw-field__toggle { flex: 0 0 auto; min-height: 44px; margin: 0; padding: 0 12px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 12px; font-size: 12px; font-weight: 800; }
.action-gap { margin-top: 16px; }
.primary { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; margin: 16px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 700; line-height: 1.2; }
.primary[disabled], .secondary[disabled] { opacity: .55; }
.secondary { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 46px; margin: 12px 0 0; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 999px; font-size: 14px; font-weight: 700; line-height: 1.2; }
.feedback { margin-top: 14px; padding: 14px 15px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; }
.feedback.success { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }
.feedback.warn { color: var(--m3-on-warning-container); background: var(--m3-warning-container); border-color: var(--m3-warning-border); }
.feedback__title { font-size: 15px; font-weight: 750; margin-bottom: 4px; }
.feedback__copy { font-size: 14px; line-height: 1.5; }
@media(min-width:680px){.content{padding:28px 40px 56px;}}
</style>

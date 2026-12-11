<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { ApiError } from '@codestrike/contracts/http'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { t } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import { themeClass } from '../../theme/index'

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i
const CODE_PATTERN = /^\d{6}$/

const api = createStudentApiClient()
const email = ref('')
const code = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)

const sending = ref(false)
const submitting = ref(false)
const cooldownSeconds = ref(0)
const completed = ref(false)

const feedbackTitle = ref('')
const feedbackMessage = ref('')
const feedbackKind = ref<'success' | 'warn' | 'error' | ''>('')

let cooldownTimer: ReturnType<typeof setInterval> | null = null

onUnmounted(() => {
  if (cooldownTimer) clearInterval(cooldownTimer)
})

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

async function requestCode() {
  if (sending.value || cooldownSeconds.value > 0) return
  feedbackTitle.value = ''
  feedbackMessage.value = ''
  feedbackKind.value = ''

  const normalized = email.value.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(normalized)) {
    feedbackKind.value = 'error'
    feedbackMessage.value = t('security.errInvalidEmail')
    return
  }

  sending.value = true
  try {
    await api.requestPasswordRecoveryCode({ email: normalized })
    email.value = normalized
    feedbackKind.value = 'success'
    feedbackMessage.value = t('recover.codeSent')
    startCooldown()
  } catch (error) {
    const panel = toStatePanel(error)
    feedbackTitle.value = panel.title
    feedbackMessage.value = panel.message
    feedbackKind.value =
      error instanceof ApiError && error.code === 'EMAIL_UNAVAILABLE' ? 'warn' : 'error'
  } finally {
    sending.value = false
  }
}

async function submitRecovery() {
  if (submitting.value) return
  feedbackTitle.value = ''
  feedbackMessage.value = ''
  feedbackKind.value = ''

  const normalized = email.value.trim().toLowerCase()
  const trimmedCode = code.value.trim()
  if (!EMAIL_PATTERN.test(normalized)) {
    feedbackKind.value = 'error'
    feedbackMessage.value = t('security.errInvalidEmail')
    return
  }
  if (!CODE_PATTERN.test(trimmedCode)) {
    feedbackKind.value = 'error'
    feedbackMessage.value = t('security.errInvalidCode')
    return
  }
  if (newPassword.value.length < 10) {
    feedbackKind.value = 'error'
    feedbackMessage.value = t('security.errPasswordLength')
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    feedbackKind.value = 'error'
    feedbackMessage.value = t('security.errPasswordMismatch')
    return
  }

  submitting.value = true
  try {
    await api.recoverPassword({
      email: normalized,
      code: trimmedCode,
      newPassword: newPassword.value,
    })
    newPassword.value = ''
    confirmPassword.value = ''
    code.value = ''
    completed.value = true
  } catch (error) {
    const panel = toStatePanel(error)
    feedbackTitle.value = panel.title
    feedbackMessage.value = panel.message
    feedbackKind.value = 'error'
  } finally {
    submitting.value = false
  }
}

function backToLogin() {
  uni.reLaunch({ url: '/pages/auth/login' })
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('recover.eyebrow')" :title="t('recover.title')" />
    <view class="content">
      <view class="intro">
        <text class="intro__title">{{ t('recover.introTitle') }}</text>
        <text class="intro__copy">{{ t('recover.introCopy') }}</text>
      </view>

      <view v-if="completed" class="feedback success">
        <text class="feedback__title">{{ t('recover.successTitle') }}</text>
        <text class="feedback__copy">{{ t('recover.successBody') }}</text>
        <button class="primary" @click="backToLogin">{{ t('recover.backToSignIn') }}</button>
      </view>

      <template v-else>
        <view class="notice">
          <text class="notice__copy">{{ t('recover.emailOnlyNotice') }}</text>
        </view>

        <view class="form-card">
          <text class="form-heading">{{ t('recover.stepOneHeading') }}</text>
          <text class="label">{{ t('recover.emailLabel') }}</text>
          <input v-model="email" class="input" maxlength="254" :placeholder="t('recover.emailPlaceholder')" />
          <button class="secondary" :disabled="sending || cooldownSeconds > 0" @click="requestCode">
            {{ sending ? t('recover.sending') : cooldownSeconds > 0 ? t('recover.resendIn', { seconds: cooldownSeconds }) : t('recover.sendCode') }}
          </button>
        </view>

        <view class="form-card">
          <text class="form-heading">{{ t('recover.stepTwoHeading') }}</text>
          <text class="label">{{ t('recover.codeLabel') }}</text>
          <input v-model="code" class="input" type="number" maxlength="6" :placeholder="t('recover.codePlaceholder')" />

          <text class="label field">{{ t('recover.newPassword') }}</text>
          <view class="pw-field">
            <input v-model="newPassword" class="pw-field__input" :password="!showNewPassword" maxlength="128" :placeholder="t('recover.newPasswordPlaceholder')" />
            <button class="pw-field__toggle" type="button" :aria-label="showNewPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showNewPassword = !showNewPassword">{{ showNewPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
          </view>

          <text class="label field">{{ t('recover.confirmPassword') }}</text>
          <view class="pw-field">
            <input v-model="confirmPassword" class="pw-field__input" :password="!showConfirmPassword" maxlength="128" :placeholder="t('recover.confirmPasswordPlaceholder')" />
            <button class="pw-field__toggle" type="button" :aria-label="showConfirmPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showConfirmPassword = !showConfirmPassword">{{ showConfirmPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
          </view>

          <button class="primary" :disabled="submitting" @click="submitRecovery">
            {{ submitting ? t('recover.submitting') : t('recover.submit') }}
          </button>
          <button class="link-btn" @click="backToLogin">{{ t('recover.backToSignIn') }}</button>
        </view>

        <view
          v-if="feedbackMessage"
          class="feedback"
          :class="{
            success: feedbackKind === 'success',
            warn: feedbackKind === 'warn',
          }"
        >
          <text v-if="feedbackTitle" class="feedback__title">{{ feedbackTitle }}</text>
          <text class="feedback__copy">{{ feedbackMessage }}</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped>
.content { max-width: 560px; margin: 0 auto; padding: 20px 16px 48px; }
.intro__title,.intro__copy,.form-heading,.label,.notice__copy,.feedback__title,.feedback__copy { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 26px; font-weight: 780; line-height: 1.2; }
.intro__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.notice { margin-top: 14px; padding: 13px 15px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 20px; }
.notice__copy { font-size: 13px; font-weight: 600; line-height: 1.5; }
.form-card { margin-top: 14px; padding: 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.form-heading { margin-bottom: 14px; color: var(--m3-on-surface); font-size: 18px; font-weight: 750; }
.label { color: var(--m3-on-surface-soft); font-size: 14px; font-weight: 700; }
.field { margin-top: 16px; }
.input { width: 100%; min-height: 46px; margin-top: 7px; padding: 12px 13px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; font-size: 15px; box-sizing: border-box; }
.pw-field { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 46px; margin-top: 7px; padding: 2px 4px 2px 13px; background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; }
.pw-field:focus-within { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.pw-field__input { flex: 1; min-width: 0; height: 44px; color: var(--m3-on-surface); background: transparent; font-size: 15px; }
.pw-field__toggle { flex: 0 0 auto; min-height: 44px; margin: 0; padding: 0 12px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 12px; font-size: 12px; font-weight: 800; }
.primary { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; margin: 18px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 700; line-height: 1.2; }
.primary[disabled], .secondary[disabled] { opacity: .55; }
.secondary { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 46px; margin: 14px 0 0; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border: 1px solid var(--m3-primary-border); border-radius: 999px; font-size: 14px; font-weight: 700; line-height: 1.2; }
.link-btn { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 44px; margin: 10px 0 0; color: var(--m3-on-surface-soft); background: transparent; font-size: 14px; font-weight: 700; line-height: 1.2; }
.link-btn::after { border: none; }
.feedback { margin-top: 14px; padding: 15px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; }
.feedback.success { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }
.feedback.warn { color: var(--m3-on-warning-container); background: var(--m3-warning-container); border-color: var(--m3-warning-border); }
.feedback__title { font-size: 15px; font-weight: 750; margin-bottom: 4px; }
.feedback__copy { font-size: 14px; line-height: 1.5; }
@media(min-width:680px){.content{padding:28px 40px 56px;}}
</style>

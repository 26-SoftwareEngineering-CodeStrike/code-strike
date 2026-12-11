<script setup lang="ts">
import { ref } from 'vue'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { t } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const submitting = ref(false)
const errorTitle = ref('')
const errorMessage = ref('')
const usernameError = ref('')
const passwordError = ref('')

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/

function validate(): boolean {
  const name = username.value.trim()
  usernameError.value = ''
  passwordError.value = ''
  if (name.length < 3 || name.length > 64) {
    usernameError.value = t('register.errUsernameLen')
  } else if (!USERNAME_PATTERN.test(name)) {
    usernameError.value = t('register.errUsernameChars')
  }
  if (password.value.length < 10) {
    passwordError.value = t('register.errPasswordMin')
  } else if (password.value.length > 128) {
    passwordError.value = t('register.errPasswordMax')
  } else if (confirmPassword.value !== password.value) {
    passwordError.value = t('register.errPasswordMatch')
  }
  return !usernameError.value && !passwordError.value
}

async function createAccount() {
  if (submitting.value) return
  if (!validate()) return
  errorTitle.value = ''
  errorMessage.value = ''
  submitting.value = true
  try {
    await api.register({ username: username.value.trim(), password: password.value })
    password.value = ''
    confirmPassword.value = ''
    uni.reLaunch({ url: '/pages/profile/index' })
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    submitting.value = false
  }
}

function openLogin() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/auth/login' }) })
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('register.eyebrow')" :title="t('register.title')" />
    <view class="content">
      <view class="intro">
        <text class="intro__title">{{ t('register.introTitle') }}</text>
        <text class="intro__copy">{{ t('register.introCopy') }}</text>
      </view>

      <view class="form-card">
        <text class="form-heading">{{ t('register.formHeading') }}</text>
        <text class="label">{{ t('login.username') }}</text>
        <input v-model="username" class="input" maxlength="64" :placeholder="t('login.usernamePlaceholder')" />
        <text v-if="usernameError" class="field-error">{{ usernameError }}</text>
        <text class="hint">{{ t('register.usernameHint') }}</text>
        <text class="label field">{{ t('login.password') }}</text>
        <view class="pw-field">
          <input v-model="password" class="pw-field__input" :password="!showPassword" maxlength="128" :placeholder="t('register.passwordPlaceholder')" />
          <button class="pw-field__toggle" type="button" :aria-label="showPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showPassword = !showPassword">{{ showPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
        </view>
        <text class="label field">{{ t('register.confirmPassword') }}</text>
        <view class="pw-field">
          <input v-model="confirmPassword" class="pw-field__input" :password="!showConfirmPassword" maxlength="128" :placeholder="t('register.confirmPlaceholder')" />
          <button class="pw-field__toggle" type="button" :aria-label="showConfirmPassword ? t('common.hidePasswordAria') : t('common.showPasswordAria')" @click="showConfirmPassword = !showConfirmPassword">{{ showConfirmPassword ? t('common.hidePassword') : t('common.showPassword') }}</button>
        </view>
        <text v-if="passwordError" class="field-error">{{ passwordError }}</text>
        <button class="primary" :disabled="submitting" @click="createAccount">{{ submitting ? t('register.creating') : t('register.title') }}</button>
        <view class="switch-row">
          <text class="switch-row__copy">{{ t('register.alreadyRegistered') }}</text>
          <button class="link" @click="openLogin">{{ t('register.signInInstead') }}</button>
        </view>
      </view>

      <view class="notice">
        <text class="notice__title">{{ t('register.recoveryTitle') }}</text>
        <text class="notice__copy">{{ t('register.recoveryCopy') }}</text>
      </view>

      <view v-if="errorMessage" class="feedback">
        <text class="feedback__title">{{ errorTitle || t('register.failed') }}</text>
        <text class="feedback__copy">{{ errorMessage }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.content { max-width: 560px; margin: 0 auto; padding: 20px 16px 40px; }
.intro__title,.intro__copy,.form-heading,.label,.hint,.field-error,.feedback__title,.feedback__copy,.notice__title,.notice__copy { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 26px; font-weight: 780; line-height: 1.2; }
.intro__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.form-card { margin-top: 14px; padding: 18px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 24px; box-shadow: var(--m3-shadow-soft); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.form-heading { margin-bottom: 16px; color: var(--m3-on-surface); font-size: 20px; font-weight: 750; }
.label { color: var(--m3-on-surface-soft); font-size: 14px; font-weight: 700; }.field { margin-top: 20px; }
.input { width: 100%; min-height: 46px; margin-top: 7px; padding: 12px 13px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; font-size: 15px; }
.pw-field { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 46px; margin-top: 7px; padding: 2px 4px 2px 13px; background: var(--m3-surface-container); border: 1px solid var(--m3-outline-variant); border-radius: 16px; }
.pw-field:focus-within { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.pw-field__input { flex: 1; min-width: 0; height: 44px; color: var(--m3-on-surface); background: transparent; font-size: 15px; }
.pw-field__toggle { flex: 0 0 auto; min-height: 44px; margin: 0; padding: 0 12px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 12px; font-size: 12px; font-weight: 800; }
.hint { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.field-error { margin-top: 10px; color: var(--m3-on-danger-container); font-size: 13px; line-height: 1.4; }
.primary { width: 100%; min-height: 48px; margin: 20px 0 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 700; }
.primary[disabled] { opacity: .55; }
.switch-row { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 18px; }
.switch-row__copy { color: var(--m3-on-surface-variant); font-size: 13px; }
.link { min-height: 44px; margin: 0; padding: 0 6px; color: var(--m3-primary); background: transparent; font-size: 13px; font-weight: 700; }
.notice { margin-top: 14px; padding: 14px 16px; color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); border-radius: 20px; }
.notice__title { font-size: 15px; font-weight: 750; }.notice__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.feedback { margin-top: 14px; padding: 15px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; }
.feedback__title { font-size: 15px; font-weight: 750; }.feedback__copy { margin-top: 4px; font-size: 14px; line-height: 1.5; }
@media(min-width:680px){.content{padding:28px 40px 48px;}}
</style>

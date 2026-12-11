<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api/runtime'
import { toElementFeedback } from '../api/error-feedback'
import { t, toggleLocale } from '../i18n'
import { adminReturnPath } from '../router/navigation'

const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
const errorType = ref<'success' | 'warning' | 'info' | 'error'>('error')

async function submit() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    await api.signIn({ username: username.value.trim(), password: password.value })
    password.value = ''
    await router.replace(adminReturnPath(route.query.next))
  } catch (failure) {
    const feedback = toElementFeedback(failure)
    errorType.value = feedback.type
    error.value = feedback.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="login-page">
    <el-card class="login-panel" shadow="never">
      <div class="login-panel__head">
        <div class="brand__mark brand__mark--on-light">CS</div>
        <el-button plain :aria-label="t('shell.switchLangAria')" @click="toggleLocale">{{ t('shell.switchLang') }}</el-button>
      </div>
      <h1>{{ t('login.title') }}</h1>
      <el-form label-position="top" @submit.prevent="submit">
        <el-form-item :label="t('login.username')"><el-input v-model="username" required autocomplete="username" maxlength="64" /></el-form-item>
        <el-form-item :label="t('login.password')"><el-input v-model="password" required type="password" show-password autocomplete="current-password" maxlength="128" /></el-form-item>
        <el-alert v-if="error" :title="error" :type="errorType" :closable="false" />
        <el-button class="login-submit" type="primary" native-type="submit" :loading="busy">{{ t('login.submit') }}</el-button>
      </el-form>
    </el-card>
  </main>
</template>

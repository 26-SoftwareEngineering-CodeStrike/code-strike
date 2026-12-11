<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElConfigProvider, ElMessage } from 'element-plus'
import enLocale from 'element-plus/es/locale/lang/en'
import zhCnLocale from 'element-plus/es/locale/lang/zh-cn'
import { api, live, sessionUser } from './api/runtime'
import { toElementFeedback } from './api/error-feedback'
import { locale, t, toggleLocale, type MessageKey } from './i18n'
const route = useRoute()
const router = useRouter()
const signingOut = ref(false)
const elLocale = computed(() => (locale.value === 'zh-CN' ? zhCnLocale : enLocale))
const pageTitle = computed(() => {
  const key = route.meta.titleKey as MessageKey | undefined
  return key ? t(key) : String(route.meta.title ?? t('route.dashboard'))
})

watch(sessionUser, (user, previous) => {
  if (!user && previous && !signingOut.value && route.path !== '/login') {
    void router.replace({ path: '/login', query: { next: route.fullPath } })
  }
})

async function logout() {
  signingOut.value = true
  try {
    await api.signOut()
    ElMessage.success(t('shell.signedOut'))
  } catch (error) {
    ElMessage(toElementFeedback(error))
  } finally {
    await router.replace('/login')
    signingOut.value = false
  }
}
</script>

<template>
  <el-config-provider :locale="elLocale">
    <router-view v-if="live && route.path === '/login'" />
    <el-container v-else-if="!live || sessionUser" class="admin-shell" :key="sessionUser?.id">
      <el-aside class="admin-shell__aside" width="248px">
        <div class="brand">
          <div class="brand__mark">CS</div>
          <div><strong>CodeStrike</strong><span>{{ t('brand.subtitle') }}</span></div>
        </div>
        <el-menu class="side-menu" :default-active="route.path" router>
          <el-menu-item index="/"><span class="menu-index">01</span><span>{{ t('nav.dashboard') }}</span></el-menu-item>
          <el-menu-item index="/competitions"><span class="menu-index">02</span><span>{{ t('nav.competitions') }}</span></el-menu-item>
          <el-menu-item index="/moderation"><span class="menu-index">03</span><span>{{ t('nav.moderation') }}</span></el-menu-item>
          <el-menu-item index="/skills"><span class="menu-index">04</span><span>{{ t('nav.skills') }}</span></el-menu-item>
        </el-menu>
        <div v-if="!live" class="prototype-label">{{ t('shell.prototypeLabel') }}</div>
      </el-aside>
      <el-container>
        <el-header class="topbar">
          <div>
            <span class="topbar__eyebrow">{{ t('shell.eyebrow') }}</span>
            <h1>{{ pageTitle }}</h1>
          </div>
          <div class="toolbar">
            <el-button plain :aria-label="t('shell.switchLangAria')" @click="toggleLocale">{{ t('shell.switchLang') }}</el-button>
            <template v-if="live">
              <span class="topbar__user">{{ sessionUser?.username }}</span>
              <el-button :loading="signingOut" @click="logout">{{ t('shell.signOut') }}</el-button>
            </template>
            <el-tag v-else effect="plain" type="info">{{ t('shell.adminDemo') }}</el-tag>
          </div>
        </el-header>
        <el-main class="content-area"><router-view /></el-main>
      </el-container>
    </el-container>
  </el-config-provider>
</template>

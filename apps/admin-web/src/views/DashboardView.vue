<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { DashboardData } from '@codestrike/contracts'
import { api, live } from '../api/runtime'
import { toElementFeedback } from '../api/error-feedback'
import { t, tStatus } from '../i18n'

const data = ref<DashboardData | null>(null)
const loading = ref(true)
const failure = ref('')
async function refresh() {
  loading.value = true
  failure.value = ''
  try {
    data.value = await api.getDashboard()
  } catch (error) {
    const feedback = toElementFeedback(error)
    failure.value = feedback.message
    ElMessage(feedback)
  } finally {
    loading.value = false
  }
}
onMounted(refresh)
</script>

<template>
  <div v-if="live" class="toolbar section-tools"><el-button :loading="loading" @click="refresh">{{ t('dashboard.refresh') }}</el-button></div>
  <el-alert v-if="failure" :title="failure" type="error" :closable="false" />
  <div v-if="data" class="dashboard">
    <section class="metric-grid">
      <article class="metric-card metric-card--primary"><span>{{ live ? t('dashboard.competitions') : t('dashboard.publishedCompetitions') }}</span><strong>{{ data.competitionCount }}</strong><small v-if="!live">{{ t('dashboard.fictionalRecords') }}</small></article>
      <article class="metric-card"><span>{{ t('dashboard.pendingApplications') }}</span><strong>{{ data.pendingApplicationCount }}</strong><small v-if="!live">{{ t('dashboard.teamDecisionsSeparate') }}</small></article>
      <article class="metric-card"><span>{{ t('dashboard.activeTeams') }}</span><strong>{{ data.activeTeamCount }}</strong><small v-if="!live">{{ t('dashboard.mockStateOnly') }}</small></article>
      <article class="metric-card"><span>{{ t('dashboard.moderationQueue') }}</span><strong>{{ data.moderationCount }}</strong><router-link v-if="live" to="/moderation">{{ t('dashboard.reviewQueue') }}</router-link><small v-else>{{ t('dashboard.revisionPlaceholders') }}</small></article>
    </section>
    <section class="panel-grid" :class="{ 'panel-grid--live': live }">
      <el-card class="panel" shadow="never">
        <template #header>
          <div class="panel__header"><div><span v-if="!live" class="kicker">{{ t('dashboard.catalogSnapshot') }}</span><h2>{{ live ? t('dashboard.publishedCompetitions') : t('dashboard.competitionStatus') }}</h2></div><el-button type="primary" plain @click="live && $router.push('/competitions')">{{ t('dashboard.openCatalog') }}</el-button></div>
        </template>
        <el-table :data="data.competitions" style="width: 100%">
          <el-table-column prop="title" :label="t('dashboard.colCompetition')" min-width="260" />
          <el-table-column prop="category" :label="t('dashboard.colCategory')" width="140" />
          <el-table-column :label="t('dashboard.colDeadlineStatus')" width="190">
            <template #default="scope"><el-tag :type="scope.row.deadlineStatus === 'BeforeDeadline' ? 'success' : 'info'">{{ tStatus(scope.row.deadlineStatus) }}</el-tag></template>
          </el-table-column>
        </el-table>
      </el-card>
      <el-card v-if="!live" class="panel boundary-panel" shadow="never">
        <span class="kicker">{{ t('dashboard.deliveryBoundary') }}</span><h2>{{ t('dashboard.phase1Narrow') }}</h2>
        <p>{{ t('dashboard.phase1Copy') }}</p>
        <ul><li>{{ t('dashboard.phase1Bullet1') }} <code>/api/v1</code></li><li>{{ t('dashboard.phase1Bullet2') }}</li><li>{{ t('dashboard.phase1Bullet3') }}</li></ul>
      </el-card>
    </section>
  </div>
  <el-skeleton v-else-if="loading" :rows="8" animated />
</template>

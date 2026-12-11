<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { DashboardData } from '@codestrike/contracts'
import { api, live } from '../api/runtime'
import { toElementFeedback } from '../api/error-feedback'
import { t, tStatus, type MessageKey } from '../i18n'

const data = ref<DashboardData | null>(null)
const loading = ref(true)
const failure = ref('')

/**
 * The queues an administrator is actually authorized to open. Each one is served
 * by the Admin-guarded `/moderation` or `/moderation/recruitments` endpoint and
 * is reachable through the `/moderation` route, which reads `queue` and `status`
 * from the query string. Nothing here points at a route that does not exist.
 */
const moderationQueues: { queue: 'Content' | 'Competition' | 'Recruitment'; labelKey: MessageKey }[] = [
  { queue: 'Content', labelKey: 'moderation.queueContent' },
  { queue: 'Competition', labelKey: 'moderation.queueCompetition' },
  { queue: 'Recruitment', labelKey: 'moderation.queueRecruitment' },
]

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
      <article class="metric-card metric-card--primary">
        <span>{{ live ? t('dashboard.competitions') : t('dashboard.publishedCompetitions') }}</span>
        <strong>{{ data.competitionCount }}</strong>
        <router-link v-if="live" class="metric-card__link" to="/competitions">{{ t('dashboard.openCatalog') }}</router-link>
        <small v-else>{{ t('dashboard.fictionalRecords') }}</small>
      </article>
      <article class="metric-card">
        <span>{{ t('dashboard.pendingApplications') }}</span>
        <strong>{{ data.pendingApplicationCount }}</strong>
        <small v-if="!live">{{ t('dashboard.teamDecisionsSeparate') }}</small>
      </article>
      <article class="metric-card">
        <span>{{ t('dashboard.activeTeams') }}</span>
        <strong>{{ data.activeTeamCount }}</strong>
        <small v-if="!live">{{ t('dashboard.mockStateOnly') }}</small>
      </article>
      <article class="metric-card">
        <span>{{ t('dashboard.moderationQueue') }}</span>
        <strong>{{ data.moderationCount }}</strong>
        <router-link
          v-if="live"
          class="metric-card__link"
          :to="{ path: '/moderation', query: { queue: 'Content', status: 'Pending' } }"
        >{{ t('dashboard.reviewQueue') }}</router-link>
        <small v-else>{{ t('dashboard.revisionPlaceholders') }}</small>
      </article>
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
    <section class="panel-grid" :class="{ 'panel-grid--live': !live }">
      <el-card v-if="live" class="panel" shadow="never">
        <template #header>
          <div class="panel__header"><h2>{{ t('moderation.heading') }}</h2></div>
        </template>
        <ul class="queue-links">
          <li v-for="entry in moderationQueues" :key="entry.queue">
            <router-link
              class="queue-link"
              :to="{ path: '/moderation', query: { queue: entry.queue, status: 'Pending' } }"
            >
              <span>{{ t(entry.labelKey) }}</span>
              <span class="queue-link__meta">{{ tStatus('Pending') }}</span>
            </router-link>
          </li>
        </ul>
      </el-card>
      <el-card class="panel" shadow="never">
        <template #header>
          <div class="panel__header"><h2>{{ t('skills.heading') }}</h2></div>
        </template>
        <ul class="queue-links">
          <li>
            <router-link class="queue-link" to="/skills">
              <span>{{ t('nav.skills') }}</span>
            </router-link>
          </li>
        </ul>
      </el-card>
    </section>
  </div>
  <el-skeleton v-else-if="loading" :rows="8" animated />
</template>

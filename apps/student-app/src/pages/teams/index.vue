<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { MyTeamItem, PrototypeActor } from '@codestrike/contracts'
import { currentTransportConfig } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { isAuthenticated } from '../../api/session'
import { buildSignInUrl } from '../auth/login.vue'
import { locale, t, tFeedback, tRole, tStatus } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import PersonaSwitcher from '../../components/PersonaSwitcher.vue'
import StatePanel from '../../components/StatePanel.vue'
import StatusBadge from '../../components/StatusBadge.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const personaAvailable = api.personaSwitchingAvailable
const actors = ref<PrototypeActor[]>([])
const actorId = ref('visitor')
const currentTeams = ref<MyTeamItem[]>([])
const historyTeams = ref<MyTeamItem[]>([])
const loading = ref(true)
const errorMessage = ref('')
const labOpen = ref(false)

/**
 * The sign-in call to action belongs to the API build only. Mock mode keeps its
 * deterministic "Student access required" panel.
 */
const apiMode = currentTransportConfig().mode === 'api'
const needsSignIn = computed(() => apiMode && !isAuthenticated())
function signIn() { uni.navigateTo({ url: buildSignInUrl('/pages/teams/index') }) }

onShow(initialize)
async function initialize() { if (personaAvailable) { const [available, current] = await Promise.all([api.listPrototypeActors(), api.getPrototypeActor()]); actors.value = available.filter((actor) => ['visitor', 'student-alex', 'student-incomplete', 'captain-alpha', 'alpha-successor', 'captain-delta', 'former-captain-alpha'].includes(actor.id)); actorId.value = current.id } await loadTeams() }
async function selectActor(id: string) { const result = await api.selectPrototypeActor(id); if (result.ok) actorId.value = id; await loadTeams() }
async function loadTeams() { loading.value = true; errorMessage.value = ''; const result = await api.listMyTeams(); if (result.ok && result.data) { currentTeams.value = result.data.current; historyTeams.value = result.data.history } else { currentTeams.value = []; historyTeams.value = []; errorMessage.value = tFeedback(result.message, result.code) } loading.value = false }
function openRecruitment(teamId: string) { uni.navigateTo({ url: `/pages/teams/recruitment?id=${teamId}` }) }
function openReview(teamId: string) { uni.navigateTo({ url: `/pages/captain/review?id=${teamId}` }) }
function openOperations(teamId: string) { uni.navigateTo({ url: `/pages/teams/operations?id=${teamId}` }) }
function openCreate() { uni.navigateTo({ url: '/pages/teams/create' }) }
function openApplications() { uni.navigateTo({ url: '/pages/applications/history' }) }
function publicationTone(status: string): 'positive' | 'warning' | 'danger' | 'neutral' { if (status === 'Published') return 'positive'; if (status === 'Rejected' || status === 'Delisted') return 'danger'; if (status === 'Pending') return 'warning'; return 'neutral' }
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader :demo="personaAvailable" :eyebrow="t('teams.eyebrow')" :title="t('teams.title')" @demo="labOpen = true" />
    <view class="content">
      <view class="intro"><text class="intro__title">{{ t('teams.introTitle') }}</text><text class="intro__copy">{{ t('teams.introCopy') }}</text></view>
      <StatePanel v-if="loading" :title="t('teams.loadingTitle')" :message="t('teams.loadingMsg')" />
      <StatePanel v-else-if="needsSignIn" :title="t('teams.signInTitle')" :message="t('teams.signInMsg')" :action-label="t('common.signIn')" @action="signIn" />
      <StatePanel v-else-if="errorMessage" :title="t('teams.accessRequired')" :message="errorMessage" />
      <template v-else>
        <view class="section-head"><text class="section-head__title">{{ t('teams.currentHeading') }}</text><text class="section-head__count">{{ currentTeams.length }}</text></view>
        <StatePanel v-if="currentTeams.length === 0" compact :title="t('teams.noCurrentTitle')" :message="t('teams.noCurrentMsg')" />
        <view v-for="team in currentTeams" :key="team.membershipId" class="team-card">
          <view class="team-card__top"><view><text class="competition">{{ team.competitionTitle }}</text><text class="team-name">{{ team.name }}</text></view><StatusBadge :label="tRole(team.membershipRole, true)" :tone="team.membershipRole === 'Captain' ? 'info' : 'neutral'" /></view>
          <view class="team-card__status"><StatusBadge :label="tStatus(team.publication, true)" :tone="publicationTone(team.publication)" /><text>{{ tStatus(team.lifecycle) }}</text><text>{{ t('teams.recruitmentSwitch', { state: locale === 'zh-CN' ? tStatus(team.recruitmentSwitch) : team.recruitmentSwitch.toLowerCase() }) }}</text></view>
          <view class="facts"><view><text class="fact__label">{{ t('teams.captain') }}</text><text class="fact__value">@{{ team.captainUsername }}</text></view><view><text class="fact__label">{{ t('teams.members') }}</text><text class="fact__value">{{ team.memberCount }} / {{ team.capacity }}</text></view></view>
          <view class="actions"><button v-if="team.canManageRecruitment" class="manage-recruitment" @click="openRecruitment(team.id)">{{ t('teams.manageRecruitment') }}</button><button v-if="team.canReviewApplications" class="review-applications" @click="openReview(team.id)">{{ t('teams.reviewApplications') }}</button><button class="manage-members" @click="openOperations(team.id)">{{ team.canManageMembers ? t('teams.manageMembers') : t('teams.viewOrLeave') }}</button></view>
        </view>

        <view class="section-head history-head"><text class="section-head__title">{{ t('teams.pastHeading') }}</text><text class="section-head__count">{{ historyTeams.length }}</text></view>
        <StatePanel v-if="historyTeams.length === 0" compact :title="t('teams.noHistoryTitle')" :message="t('teams.noHistoryMsg')" />
        <view v-for="team in historyTeams" :key="team.membershipId" class="history-card"><view><text class="competition">{{ team.competitionTitle }}</text><text class="history-card__name">{{ team.name }}</text></view><view class="history-card__meta"><StatusBadge :label="t('teams.endedBadge')" tone="neutral" /><StatusBadge :label="tStatus(team.lifecycle, true)" :tone="team.lifecycle === 'Dissolved' ? 'danger' : 'neutral'" /></view><text class="history-card__note">{{ t('teams.historyNote') }}</text></view>
        <view class="global-actions"><button class="create" @click="openCreate">{{ t('teams.createTeam') }}</button><button @click="openApplications">{{ t('teams.myApplications') }}</button></view>
      </template>
    </view>
    <PersonaSwitcher v-if="personaAvailable" :actors="actors" :selected-id="actorId" overlay :open="labOpen" @select="selectActor" @close="labOpen = false" />
    <CsBottomNav active="Teams" />
  </view>
</template>

<style scoped>
.content { max-width: 900px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(132px + constant(safe-area-inset-bottom)); padding-bottom: calc(132px + env(safe-area-inset-bottom)); }
.intro__title, .intro__copy, .section-head__title, .competition, .team-name, .fact__label, .fact__value, .history-card__name, .history-card__note { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 28px; font-weight: 850; line-height: 1.18; letter-spacing: -0.025em; }
.intro__copy { max-width: 620px; margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.section-head { display: flex; align-items: center; justify-content: space-between; margin: 26px 4px 12px; }
.section-head__title { color: var(--m3-on-surface); font-size: 20px; font-weight: 850; letter-spacing: -0.02em; }
.section-head__count { display: flex; align-items: center; justify-content: center; min-width: 32px; height: 28px; padding: 0 9px; color: var(--m3-on-tertiary-container); background: var(--m3-tertiary-container); border-radius: 999px; font-size: 13px; font-weight: 850; }
.team-card, .history-card { margin-top: 12px; padding: 20px; background: var(--m3-surface-container-low); border: 1px solid var(--m3-outline-variant); border-radius: 26px; box-shadow: var(--m3-shadow-soft); }
.team-card__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.competition { color: var(--m3-on-surface-variant); font-size: 13px; font-weight: 650; line-height: 1.35; }
.team-name { margin-top: 4px; color: var(--m3-on-surface); font-size: 20px; font-weight: 850; letter-spacing: -0.02em; }
.team-card__status { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 14px; color: var(--m3-on-surface-variant); font-size: 13px; font-weight: 650; }
.facts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; padding: 14px; background: var(--m3-surface-container); border-radius: 18px; }
.fact__label { color: var(--m3-on-surface-subtle); font-size: 12px; font-weight: 700; }
.fact__value { margin-top: 3px; color: var(--m3-on-surface); font-size: 15px; font-weight: 800; }
.actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 16px; }
.actions .manage-members { grid-column: 1 / -1; }
.actions button, .global-actions button { min-height: 46px; margin: 0; padding: 0 14px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; font-size: 14px; font-weight: 800; line-height: 1.25; }
.actions button:active, .global-actions button:active { border-radius: 14px; }
.history-head { margin-top: 32px; }
.history-card__name { margin-top: 4px; color: var(--m3-on-surface); font-size: 18px; font-weight: 800; }
.history-card__meta { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 13px; }
.history-card__note { margin-top: 11px; color: var(--m3-on-surface-variant); font-size: 14px; line-height: 1.45; }
.global-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 22px; }
.global-actions .create { color: var(--m3-on-tertiary); background: var(--m3-tertiary); box-shadow: var(--m3-shadow-soft); }
@media (min-width: 680px) { .content { padding: 28px 40px 142px; padding-bottom: calc(142px + env(safe-area-inset-bottom)); } }
@media (max-width: 340px) { .global-actions { grid-template-columns: 1fr; } }
</style>

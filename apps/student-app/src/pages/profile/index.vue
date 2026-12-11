<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import type { ProfileDto, SkillDto } from '@codestrike/contracts'
import { createStudentApiClient } from '../../api/client'
import { toStatePanel } from '../../api/error-presentation'
import { sessionUser } from '../../api/session'
import { locale, t, tRole, type MessageKey } from '../../i18n/index'
import CsBottomNav from '../../components/CsBottomNav.vue'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'

const api = createStudentApiClient()
const loading = ref(true)
const saving = ref(false)
const errorTitle = ref('')
const errorMessage = ref('')
const notice = ref('')
const noticeFailed = ref(false)
const profile = ref<ProfileDto | null>(null)
const catalog = ref<SkillDto[]>([])
const selectedSkillIds = ref<string[]>([])

const name = ref('')
const college = ref('')
const major = ref('')
const academicYear = ref('')
const sex = ref('')
const briefCv = ref('')
const wechatId = ref('')
const qqId = ref('')
const mbti = ref('')
const hobbies = ref('')

const MISSING_LABEL_KEYS: Record<string, MessageKey> = {
  name: 'profile.name',
  college: 'profile.college',
  major: 'profile.major',
  academicYear: 'profile.academicYear',
  sex: 'profile.sex',
  briefCv: 'profile.briefCv',
  skills: 'profile.skillsHeading',
  contact: 'profile.contactMissing',
}

const missingLabels = computed(() =>
  (profile.value?.missingFields ?? []).map((field) =>
    MISSING_LABEL_KEYS[field] ? t(MISSING_LABEL_KEYS[field]) : field,
  ),
)
const missingSeparator = computed(() => (locale.value === 'zh-CN' ? '、' : ', '))
const signedIn = computed(() => sessionUser.value !== null)

onShow(load)

async function load() {
  loading.value = true
  errorTitle.value = ''
  errorMessage.value = ''
  try {
    await api.restoreSession()
    if (!sessionUser.value) {
      profile.value = null
      return
    }
    const [ownProfile, skills] = await Promise.all([api.getProfile(), api.listSkills()])
    catalog.value = skills
    applyProfile(ownProfile)
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  } finally {
    loading.value = false
  }
}

function applyProfile(value: ProfileDto) {
  profile.value = value
  name.value = value.name ?? ''
  college.value = value.college ?? ''
  major.value = value.major ?? ''
  academicYear.value = value.academicYear ?? ''
  sex.value = value.sex ?? ''
  briefCv.value = value.briefCv ?? ''
  wechatId.value = value.wechatId ?? ''
  qqId.value = value.qqId ?? ''
  mbti.value = value.mbti ?? ''
  hobbies.value = value.hobbies ?? ''
  selectedSkillIds.value = [...value.skillIds]
}

function toggleSkill(id: string) {
  selectedSkillIds.value = selectedSkillIds.value.includes(id)
    ? selectedSkillIds.value.filter((item) => item !== id)
    : [...selectedSkillIds.value, id]
}

async function save() {
  if (saving.value) return
  saving.value = true
  errorTitle.value = ''
  errorMessage.value = ''
  notice.value = ''
  noticeFailed.value = false
  try {
    await api.saveProfile({
      name: name.value.trim(),
      college: college.value.trim(),
      major: major.value.trim(),
      academicYear: academicYear.value.trim(),
      sex: sex.value.trim(),
      briefCv: briefCv.value.trim(),
      wechatId: wechatId.value.trim(),
      qqId: qqId.value.trim(),
      mbti: mbti.value.trim(),
      hobbies: hobbies.value.trim(),
      skillIds: selectedSkillIds.value,
    })
    const saved = await api.getProfile()
    applyProfile(saved)
    notice.value = saved.complete
      ? t('profile.savedComplete')
      : t('profile.savedIncomplete')
    noticeFailed.value = !saved.complete
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
    noticeFailed.value = true
  } finally {
    saving.value = false
  }
}

async function signOut() {
  try {
    await api.logout()
  } catch (error) {
    const panel = toStatePanel(error)
    errorTitle.value = panel.title
    errorMessage.value = panel.message
  }
  profile.value = null
  uni.reLaunch({ url: '/pages/auth/login' })
}

function openLogin() {
  uni.navigateTo({ url: '/pages/auth/login' })
}
function openRegister() {
  uni.navigateTo({ url: '/pages/auth/register' })
}
function openNotifications() {
  uni.navigateTo({ url: '/pages/notifications/index' })
}
function openSecurity() {
  uni.navigateTo({ url: '/pages/profile/security' })
}
function openFavorites() {
  uni.navigateTo({ url: '/pages/profile/activity?tab=favorites' })
}
function openMyPosts() {
  uni.navigateTo({ url: '/pages/profile/activity?tab=posts' })
}
function openSubmissions() {
  uni.navigateTo({ url: '/pages/community/submissions' })
}
</script>

<template>
  <view class="page-shell">
    <CsHeader :eyebrow="t('profile.eyebrow')" :title="t('profile.title')" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('profile.loadingTitle')" :message="t('profile.loadingMsg')" />

      <template v-else-if="!signedIn">
        <view class="intro">
          <text class="intro__title">{{ t('profile.signInTitle') }}</text>
          <text class="intro__copy">{{ t('profile.signInCopy') }}</text>
        </view>
        <view class="form-card">
          <text class="form-heading">{{ t('profile.accountHeading') }}</text>
          <text class="copy">{{ t('profile.accountCopy') }}</text>
          <button class="primary" @click="openLogin">{{ t('common.signIn') }}</button>
          <button class="secondary" @click="openRegister">{{ t('login.createAccount') }}</button>
        </view>
      </template>

      <template v-else>
        <view class="identity">
          <view class="identity__mark"><text>CS</text></view>
          <view class="identity__copy">
            <text class="identity__name">{{ sessionUser?.username }}</text>
            <text class="identity__role">{{ t('profile.roleAccount', { role: tRole(sessionUser?.role || '') }) }}</text>
          </view>
          <button v-if="api.notifications" class="identity__inbox" @click="openNotifications">{{ t('profile.notifications') }}</button>
        </view>

        <view v-if="profile && !profile.complete" class="notice">
          <text class="notice__title">{{ t('profile.incompleteTitle') }}</text>
          <text class="notice__copy">{{ t('profile.incompleteCopy', { fields: missingLabels.join(missingSeparator) }) }}</text>
        </view>
        <view v-else-if="profile" class="notice notice--ready">
          <text class="notice__title">{{ t('profile.completeTitle') }}</text>
          <text class="notice__copy">{{ t('profile.completeCopy') }}</text>
        </view>

        <view v-if="api.community" class="form-card hub-card">
          <text class="form-heading">{{ t('profile.hubHeading') }}</text>
          <text class="copy">{{ t('profile.hubCopy') }}</text>
          <view class="hub-list">
            <button class="hub-row" @click="openSecurity">
              <view class="hub-row__body">
                <text class="hub-row__title">{{ t('profile.hubSecurity') }}</text>
                <text class="hub-row__copy">
                  {{ sessionUser?.email ? t('profile.hubSecurityBound', { email: sessionUser.email }) : t('profile.hubSecurityUnbound') }}
                </text>
              </view>
              <text class="hub-row__arrow">›</text>
            </button>
            <button class="hub-row" @click="openFavorites">
              <view class="hub-row__body">
                <text class="hub-row__title">{{ t('profile.hubFavorites') }}</text>
                <text class="hub-row__copy">{{ t('profile.hubFavoritesCopy') }}</text>
              </view>
              <text class="hub-row__arrow">›</text>
            </button>
            <button class="hub-row" @click="openMyPosts">
              <view class="hub-row__body">
                <text class="hub-row__title">{{ t('profile.hubPosts') }}</text>
                <text class="hub-row__copy">{{ t('profile.hubPostsCopy') }}</text>
              </view>
              <text class="hub-row__arrow">›</text>
            </button>
            <button class="hub-row" @click="openSubmissions">
              <view class="hub-row__body">
                <text class="hub-row__title">{{ t('profile.hubSubmissions') }}</text>
                <text class="hub-row__copy">{{ t('profile.hubSubmissionsCopy') }}</text>
              </view>
              <text class="hub-row__arrow">›</text>
            </button>
            <button v-if="api.notifications" class="hub-row" @click="openNotifications">
              <view class="hub-row__body">
                <text class="hub-row__title">{{ t('profile.hubNotifications') }}</text>
                <text class="hub-row__copy">{{ t('profile.hubNotificationsCopy') }}</text>
              </view>
              <text class="hub-row__arrow">›</text>
            </button>
          </view>
        </view>

        <view v-if="errorMessage" class="feedback">
          <text class="feedback__title">{{ errorTitle || t('common.somethingWrong') }}</text>
          <text class="feedback__copy">{{ errorMessage }}</text>
        </view>
        <view v-if="notice" class="feedback" :class="{ success: !noticeFailed }">
          <text class="feedback__copy">{{ notice }}</text>
        </view>

        <view class="form-card">
          <text class="form-heading">{{ t('profile.detailsHeading') }}</text>
          <text class="label">{{ t('profile.name') }}</text>
          <input v-model="name" class="input" maxlength="100" :placeholder="t('profile.namePlaceholder')" />
          <text class="label field">{{ t('profile.college') }}</text>
          <input v-model="college" class="input" maxlength="200" :placeholder="t('profile.collegePlaceholder')" />
          <text class="label field">{{ t('profile.major') }}</text>
          <input v-model="major" class="input" maxlength="200" :placeholder="t('profile.majorPlaceholder')" />
          <text class="label field">{{ t('profile.academicYear') }}</text>
          <input v-model="academicYear" class="input" maxlength="40" :placeholder="t('profile.academicYearPlaceholder')" />
          <text class="label field">{{ t('profile.sex') }}</text>
          <input v-model="sex" class="input" maxlength="30" :placeholder="t('profile.sexPlaceholder')" />
          <text class="label field">{{ t('profile.briefCv') }}</text>
          <textarea v-model="briefCv" class="textarea" maxlength="2000" :placeholder="t('profile.briefCvPlaceholder')" />
          <text class="label field">{{ t('profile.wechatId') }}</text>
          <input v-model="wechatId" class="input" maxlength="100" :placeholder="t('profile.wechatPlaceholder')" />
          <text class="label field">{{ t('profile.qqId') }}</text>
          <input v-model="qqId" class="input" maxlength="100" :placeholder="t('profile.qqPlaceholder')" />
          <text class="label field">{{ t('profile.mbti') }}</text>
          <input v-model="mbti" class="input" maxlength="4" :placeholder="t('profile.mbtiPlaceholder')" />
          <text class="label field">{{ t('profile.hobbies') }}</text>
          <input v-model="hobbies" class="input" maxlength="200" :placeholder="t('profile.hobbiesPlaceholder')" />
        </view>

        <view class="form-card">
          <text class="form-heading">{{ t('profile.skillsHeading') }}</text>
          <text class="copy">{{ t('profile.skillsCopy') }}</text>
          <view v-if="catalog.length === 0" class="empty">
            <text class="empty__title">{{ t('profile.catalogEmptyTitle') }}</text>
            <text class="empty__copy">{{ t('profile.catalogEmptyCopy') }}</text>
          </view>
          <view v-else class="skills">
            <button v-for="skill in catalog" :key="skill.id" :class="{ active: selectedSkillIds.includes(skill.id) }" @click="toggleSkill(skill.id)">{{ skill.name }}</button>
          </view>
          <text v-if="selectedSkillIds.length > 0" class="hint">{{ t('profile.selectedCount', { count: selectedSkillIds.length }) }}</text>
        </view>

        <view class="actions">
          <button class="primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('profile.saveButton') }}</button>
          <button class="secondary" @click="signOut">{{ t('common.signOut') }}</button>
        </view>
      </template>
    </view>
    <CsBottomNav active="Me" />
  </view>
</template>

<style scoped>
.content { max-width: 620px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(128px + constant(safe-area-inset-bottom)); padding-bottom: calc(128px + env(safe-area-inset-bottom)); }
.intro__title,.intro__copy,.form-heading,.label,.hint,.copy,.feedback__title,.feedback__copy,.notice__title,.notice__copy,.empty__title,.empty__copy { display: block; }
.intro__title { color: #14213d; font-size: 26px; font-weight: 780; line-height: 1.2; }
.intro__copy { margin-top: 6px; color: #667085; font-size: 15px; line-height: 1.5; }
.identity { display: flex; align-items: center; gap: 12px; padding: 16px; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 17px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.identity__mark { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; flex: 0 0 auto; color: #14213d; background: #c9f43d; border-radius: 13px; font-size: 13px; font-weight: 800; }
.identity__copy { flex: 1; min-width: 0; }
.identity__inbox { flex: 0 0 auto; min-height: 40px; margin: 0; padding: 0 12px; color: #1e56b3; background: #eef4ff; border-radius: 10px; font-size: 13px; font-weight: 700; }
.identity__name { display: block; overflow: hidden; color: #14213d; font-size: 19px; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.identity__role { display: block; margin-top: 2px; color: #667085; font-size: 13px; }
.notice { margin-top: 14px; padding: 14px 16px; color: #6f4a00; background: #fff8e7; border: 1px solid #f1dfae; border-radius: 14px; }
.notice--ready { color: #075b49; background: #edf8f4; border-color: #cbe9df; }
.notice__title { font-size: 15px; font-weight: 750; }.notice__copy { margin-top: 3px; font-size: 14px; line-height: 1.45; }
.form-card { margin-top: 14px; padding: 18px; background: var(--cs-glass-fill); border: 1px solid var(--cs-glass-border); border-radius: 17px; box-shadow: var(--cs-glass-highlight), var(--cs-glass-shadow); -webkit-backdrop-filter: var(--cs-glass-blur); backdrop-filter: var(--cs-glass-blur); }
.form-heading { margin-bottom: 12px; color: #14213d; font-size: 20px; font-weight: 750; }
.copy { color: #667085; font-size: 14px; line-height: 1.5; }
.label { color: #475467; font-size: 14px; font-weight: 700; }.field { margin-top: 20px; }
.input { width: 100%; min-height: 46px; margin-top: 7px; padding: 12px 13px; color: #14213d; background: #f7f9fb; border: 1px solid #dfe4ea; border-radius: 11px; font-size: 15px; }
.textarea { width: 100%; min-height: 96px; margin-top: 7px; padding: 12px 13px; color: #14213d; background: #f7f9fb; border: 1px solid #dfe4ea; border-radius: 11px; font-size: 15px; line-height: 1.5; }
.hint { margin-top: 9px; color: #667085; font-size: 13px; line-height: 1.4; }
.skills { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 12px; }
.skills button { min-height: 40px; margin: 0; padding: 0 11px; color: #475467; background: #eef3f8; border: 1px solid transparent; border-radius: 9px; font-size: 13px; }
.skills button.active { color: #1d4ed8; background: #eaf1ff; border-color: #bcd0f2; font-weight: 700; }
.empty { margin-top: 12px; padding: 14px; background: #f7f9fb; border: 1px dashed #dfe4ea; border-radius: 12px; }
.empty__title { color: #344054; font-size: 14px; font-weight: 700; }.empty__copy { margin-top: 3px; color: #667085; font-size: 13px; line-height: 1.45; }
.actions { margin-top: 16px; }
.primary { width: 100%; min-height: 48px; margin: 0; color: #fff; background: #2563eb; border-radius: 12px; font-size: 15px; font-weight: 700; }
.form-card > .primary { margin-top: 16px; }
.primary[disabled] { opacity: .55; }
.secondary { width: 100%; min-height: 48px; margin: 10px 0 0; color: #344054; background: #fff; border: 1px solid #dfe4ea; border-radius: 12px; font-size: 15px; font-weight: 700; }
.feedback { margin-top: 14px; padding: 15px; color: #8a3c34; background: #fff0ec; border: 1px solid #f1d1ca; border-radius: 14px; }
.feedback.success { color: #126b57; background: #edf8f4; border-color: #cbe9df; }
.feedback__title { font-size: 15px; font-weight: 750; }.feedback__copy { font-size: 14px; line-height: 1.5; }
.hub-list { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
.hub-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 56px; margin: 0; padding: 12px 14px; text-align: left; background: #f7f9fb; border: 1px solid #dfe4ea; border-radius: 12px; line-height: 1.35; }
.hub-row::after { border: none; }
.hub-row__body { flex: 1; min-width: 0; }
.hub-row__title { display: block; color: #14213d; font-size: 15px; font-weight: 750; }
.hub-row__copy { display: block; margin-top: 2px; color: #667085; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hub-row__arrow { flex: 0 0 auto; color: #667085; font-size: 20px; font-weight: 700; }
@media(min-width:680px){.content{padding:28px 40px calc(138px + env(safe-area-inset-bottom));}}
</style>

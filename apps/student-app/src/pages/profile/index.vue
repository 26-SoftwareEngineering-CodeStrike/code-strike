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
import ThemePickerSheet from '../../components/ThemePickerSheet.vue'
import { themeClass } from '../../theme/index'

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
  <view class="page-shell" :class="themeClass">
    <CsHeader :eyebrow="t('profile.eyebrow')" :title="t('profile.title')" />
    <view class="content">
      <StatePanel v-if="loading" :title="t('profile.loadingTitle')" :message="t('profile.loadingMsg')" />

      <template v-else-if="!signedIn">
        <view class="intro intro--first">
          <text class="intro__title">{{ t('profile.signInTitle') }}</text>
          <text class="intro__copy">{{ t('profile.signInCopy') }}</text>
        </view>
        <view class="form-card">
          <text class="form-heading">{{ t('profile.accountHeading') }}</text>
          <text class="copy">{{ t('profile.accountCopy') }}</text>
          <button class="primary" @click="openLogin">{{ t('common.signIn') }}</button>
          <button class="secondary" @click="openRegister">{{ t('login.createAccount') }}</button>
        </view>
        <view class="form-card theme-card m3-enter">
          <text class="form-heading">{{ t('theme.profileHeading') }}</text>
          <text class="copy">{{ t('theme.profileCopy') }}</text>
          <ThemePickerSheet inline />
        </view>
      </template>

      <template v-else>
        <view class="identity m3-enter">
          <view class="identity__mark"><text>CS</text></view>
          <view class="identity__copy">
            <text class="identity__name">{{ sessionUser?.username }}</text>
            <text class="identity__role">{{ t('profile.roleAccount', { role: tRole(sessionUser?.role || '') }) }}</text>
          </view>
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

        <view class="form-card theme-card">
          <text class="form-heading">{{ t('theme.profileHeading') }}</text>
          <text class="copy">{{ t('theme.profileCopy') }}</text>
          <ThemePickerSheet inline />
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
.content { max-width: 620px; margin: 0 auto; padding: 20px 16px; padding-bottom: calc(132px + constant(safe-area-inset-bottom)); padding-bottom: calc(132px + env(safe-area-inset-bottom)); }
.intro { margin-top: 16px; }
.intro--first { margin-top: 0; }
.intro__title, .intro__copy, .form-heading, .label, .hint, .copy, .feedback__title, .feedback__copy, .notice__title, .notice__copy, .empty__title, .empty__copy { display: block; }
.intro__title { color: var(--m3-on-surface); font-size: 26px; font-weight: 850; line-height: 1.2; letter-spacing: -0.025em; }
.intro__copy { margin-top: 6px; color: var(--m3-on-surface-variant); font-size: 15px; line-height: 1.5; }
.theme-card { margin-top: 14px; }
.identity {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 0;
  padding: 20px;
  background: var(--m3-hero-bg);
  color: var(--m3-hero-ink);
  border-radius: var(--m3-radius-xl);
  box-shadow: var(--m3-shadow-hero);
}
.identity__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  flex: 0 0 auto;
  color: var(--m3-on-tertiary);
  background: var(--m3-tertiary);
  border-radius: 17px;
  font-size: 14px;
  font-weight: 850;
}
.identity__copy { flex: 1; min-width: 0; }
.identity__inbox {
  flex: 0 0 auto;
  min-height: 44px;
  margin: 0;
  padding: 0 16px;
  color: var(--m3-on-tertiary-container);
  background: var(--m3-tertiary-container);
  border-radius: 999px;
  font-size: 13px;
  font-weight: 800;
}
.identity__inbox:active { border-radius: 14px; }
.identity__name { display: block; overflow: hidden; color: var(--m3-hero-ink); font-size: 20px; font-weight: 850; letter-spacing: -0.02em; text-overflow: ellipsis; white-space: nowrap; }
.identity__role { display: block; margin-top: 2px; color: var(--m3-hero-copy); font-size: 13px; font-weight: 600; }
.notice { margin-top: 14px; padding: 16px 18px; color: var(--m3-on-warning-container); background: var(--m3-warning-container); border: 1px solid var(--m3-warning-border); border-radius: 22px; }
.notice--ready { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }
.notice__title { font-size: 15px; font-weight: 800; }
.notice__copy { margin-top: 4px; font-size: 14px; line-height: 1.45; }
.form-card {
  margin-top: 14px;
  padding: 20px;
  background: var(--m3-surface-container-low);
  border: 1px solid var(--m3-outline-variant);
  border-radius: var(--m3-radius-lg);
  box-shadow: var(--m3-shadow-soft);
}
.form-heading { margin-bottom: 10px; color: var(--m3-on-surface); font-size: 20px; font-weight: 850; letter-spacing: -0.02em; }
.copy { color: var(--m3-on-surface-variant); font-size: 14px; line-height: 1.5; }
.label { color: var(--m3-on-surface-soft); font-size: 13px; font-weight: 750; }
.field { margin-top: 18px; }
.input { width: 100%; min-height: 48px; margin-top: 7px; padding: 12px 14px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1.5px solid transparent; border-radius: 16px; font-size: 15px; }
.input:focus, .textarea:focus { background: var(--m3-surface-container-lowest); border-color: var(--m3-primary); box-shadow: 0 0 0 3px var(--m3-focus-ring); }
.textarea { width: 100%; min-height: 100px; margin-top: 7px; padding: 12px 14px; color: var(--m3-on-surface); background: var(--m3-surface-container); border: 1.5px solid transparent; border-radius: 16px; font-size: 15px; line-height: 1.5; }
.hint { margin-top: 9px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.4; }
.skills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.skills button { min-height: 44px; margin: 0; padding: 0 15px; color: var(--m3-on-surface-soft); background: var(--m3-surface-container); border: 1.5px solid transparent; border-radius: 14px; font-size: 13px; font-weight: 700; }
.skills button.active { color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-color: var(--m3-primary); border-radius: 999px; font-weight: 800; }
.empty { margin-top: 12px; padding: 16px; background: var(--m3-surface-container); border: 1px dashed var(--m3-outline); border-radius: 18px; }
.empty__title { color: var(--m3-on-surface); font-size: 14px; font-weight: 800; }
.empty__copy { margin-top: 3px; color: var(--m3-on-surface-variant); font-size: 13px; line-height: 1.45; }
.actions { margin-top: 18px; }
.primary { width: 100%; min-height: 50px; margin: 0; color: var(--m3-on-primary); background: var(--m3-primary); border-radius: 999px; font-size: 15px; font-weight: 800; box-shadow: 0 6px 18px var(--m3-focus-ring); }
.primary:active, .secondary:active { border-radius: 16px; }
.form-card > .primary { margin-top: 16px; }
.primary[disabled] { opacity: 0.55; }
.secondary { width: 100%; min-height: 50px; margin: 10px 0 0; color: var(--m3-on-secondary-container); background: var(--m3-secondary-container); border: 1px solid transparent; border-radius: 999px; font-size: 15px; font-weight: 800; }
.feedback { margin-top: 14px; padding: 15px 18px; color: var(--m3-on-danger-container); background: var(--m3-danger-container); border: 1px solid var(--m3-danger-border); border-radius: 20px; }
.feedback.success { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }
.feedback__title { font-size: 15px; font-weight: 800; }
.feedback__copy { font-size: 14px; line-height: 1.5; }
/* M3 Expressive Grouped List */
.hub-list { display: flex; flex-direction: column; gap: 4px; margin-top: 14px; }
.hub-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  margin: 0;
  padding: 13px 16px;
  text-align: left;
  background: var(--m3-surface-container);
  border: 1px solid transparent;
  border-radius: 10px;
  line-height: 1.35;
}
.hub-row:first-child { border-radius: 20px 20px 10px 10px; }
.hub-row:last-child { border-radius: 10px 10px 20px 20px; }
.hub-row:only-child { border-radius: 20px; }
.hub-row:active { border-radius: 18px; background: var(--m3-primary-container); }
.hub-row::after { border: none; }
.hub-row__body { flex: 1; min-width: 0; }
.hub-row__title { display: block; color: var(--m3-on-surface); font-size: 15px; font-weight: 800; }
.hub-row__copy { display: block; margin-top: 2px; color: var(--m3-on-surface-variant); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hub-row__arrow { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-radius: 999px; font-size: 18px; font-weight: 700; }
@media (min-width: 680px) { .content { padding: 28px 40px 142px; padding-bottom: calc(142px + env(safe-area-inset-bottom)); } }
</style>

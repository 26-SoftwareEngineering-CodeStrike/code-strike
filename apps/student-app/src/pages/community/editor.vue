<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { createStudentApiClient } from '../../api/client'
import { choosePostImages } from '../../api/community-images'
import { postPayload } from '../../api/community'
import { toStatePanel } from '../../api/error-presentation'
import { t } from '../../i18n/index'
import CsHeader from '../../components/CsHeader.vue'
import StatePanel from '../../components/StatePanel.vue'
import { themeClass } from '../../theme/index'

const api = createStudentApiClient()
const competitionId = ref('')
const postId = ref('')
const text = ref('')
const links = ref('')
const images = ref<string[]>([])
const loading = ref(true)
const busy = ref(false)
const ready = ref(false)
const error = ref('')
const needsProfile = ref(false)

onLoad(options => {
  competitionId.value = String(options?.competitionId || '')
  postId.value = String(options?.id || '')
  load()
})
async function load() {
  loading.value = true
  ready.value = false
  error.value = ''
  try {
    if (!api.community || (await api.restoreSession())?.role !== 'Student') throw new Error(t('editor.signInRequired'))
    if (postId.value) {
      const post = await api.community.latestPost(postId.value)
      const previews = await Promise.all(post.imageIds.map(id => api.community!.image(id)))
      text.value = post.text
      links.value = post.links.join('\n')
      images.value = previews
      competitionId.value = post.competitionId
    }
    if (!competitionId.value) throw new Error(t('editor.openFromDiscussion'))
    ready.value = true
  } catch (reason) {
    error.value = toStatePanel(reason).message
  } finally { loading.value = false }
}
async function attach() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { images.value.push(...await choosePostImages(9 - images.value.length)) }
  catch (reason) { error.value = toStatePanel(reason).message }
  finally { busy.value = false }
}
function preview(current: string) {
  uni.previewImage({ current, urls: images.value, fail: () => { error.value = t('editor.previewFailed') } })
}
function openProfile() { uni.navigateTo({url: '/pages/profile/index'}) }
async function save() {
  if (busy.value || !ready.value || !api.community) return
  busy.value = true
  error.value = ''
  needsProfile.value = false
  try {
    const body = postPayload(text.value, links.value, images.value)
    const post = postId.value
      ? await api.community.editPost(postId.value, body)
      : await api.community.createPost(competitionId.value, body)
    uni.redirectTo({url: '/pages/community/post?version=mine&id=' + encodeURIComponent(post.id)})
  } catch (reason) {
    error.value = toStatePanel(reason).message
    needsProfile.value = (reason as {code?: string})?.code === 'PROFILE_INCOMPLETE'
  } finally { busy.value = false }
}
</script>

<template>
  <view class="page-shell" :class="themeClass">
    <CsHeader back :eyebrow="t('editor.eyebrow')" :title="postId ? t('editor.editTitle') : t('editor.createTitle')" />
    <view class="cm-page cm-stack">
      <StatePanel v-if="loading" :title="t('editor.loadingTitle')" :message="t('editor.loadingMsg')" />
      <StatePanel v-else-if="!ready" :title="t('editor.errorTitle')" :message="error" :action-label="t('common.tryAgain')" @action="load" />
      <view v-else class="cm-card">
        <label class="cm-label">{{ t('editor.postText') }}<textarea v-model="text" class="cm-textarea" :maxlength="20000" :placeholder="t('editor.postTextPlaceholder')" /></label>
        <label class="cm-label">{{ t('editor.links') }}<textarea v-model="links" class="cm-textarea" :maxlength="-1" :placeholder="t('editor.linksPlaceholder')" /></label>
        <text class="cm-label">{{ t('editor.imagesLabel', { count: images.length }) }}</text>
        <view v-for="(url, index) in images" :key="index" class="cm-stack">
          <button class="cm-image-button" :aria-label="t('image.previewAria', { position: index + 1 })" @click="preview(url)"><image class="cm-preview" mode="aspectFit" :src="url" /></button>
          <button class="cm-action" :disabled="busy" @click="images.splice(index, 1)">{{ t('editor.removeImage', { index: index + 1 }) }}</button>
        </view>
        <button v-if="images.length < 9" :disabled="busy" class="cm-action" @click="attach">{{ t('editor.addImages') }}</button>
        <text class="cm-meta">{{ t('editor.imagesHint') }}</text>
        <text v-if="error" class="cm-error" role="alert">{{ error }}</text>
        <button v-if="needsProfile" class="cm-action" @click="openProfile">{{ t('editor.completeProfile') }}</button>
        <button class="cm-primary" :disabled="busy" @click="save">{{ busy ? t('editor.working') : t('editor.submitForReview') }}</button>
      </view>
    </view>
  </view>
</template>
<style src="../../styles/community.css"></style>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { ApiError } from '@codestrike/contracts/http'
import type { SkillDto } from '@codestrike/contracts'
import { api } from '../api/runtime'
import { toElementFeedback } from '../api/error-feedback'
import { t } from '../i18n'

/** Matches the backend SkillWrite bound, which is applied before the name is trimmed. */
const NAME_MAX_LENGTH = 100

const skills = shallowRef<SkillDto[]>([])
const loading = ref(false)
const loadError = ref('')

const dialogOpen = ref(false)
const renaming = shallowRef<SkillDto | null>(null)
const name = ref('')
const nameError = ref('')
const submitError = ref('')
const submitting = ref(false)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    skills.value = await api.listSkills()
  } catch (failure) {
    skills.value = []
    loadError.value = toElementFeedback(failure).message
  } finally {
    loading.value = false
  }
}

function openDialog(row: SkillDto | null) {
  renaming.value = row
  name.value = row?.name ?? ''
  nameError.value = ''
  submitError.value = ''
  dialogOpen.value = true
}

function closeDialog() {
  if (submitting.value) return
  dialogOpen.value = false
}

function validate(): boolean {
  if (name.value.length > NAME_MAX_LENGTH) {
    nameError.value = t('skills.nameTooLong')
    return false
  }
  if (!name.value.trim()) {
    nameError.value = t('skills.nameRequired')
    return false
  }
  nameError.value = ''
  return true
}

async function submit() {
  if (submitting.value || !validate()) return
  submitting.value = true
  submitError.value = ''
  const body = { name: name.value.trim() }
  try {
    if (renaming.value) {
      await api.updateSkill(renaming.value.id, body)
      ElMessage.success(t('skills.renamed'))
    } else {
      await api.createSkill(body)
      ElMessage.success(t('skills.created'))
    }
    dialogOpen.value = false
    await load()
  } catch (failure) {
    // A rejected write must never read as success, so the dialog stays open with the reason.
    submitError.value =
      failure instanceof ApiError && failure.code === 'SKILL_EXISTS'
        ? t('skills.duplicateName')
        : toElementFeedback(failure).message
  } finally {
    submitting.value = false
  }
}

onMounted(load)
</script>

<template>
  <el-card class="panel" shadow="never">
    <template #header>
      <div class="panel__header">
        <h2>{{ t('skills.heading') }}</h2>
        <div class="toolbar">
          <el-button :loading="loading" @click="load">{{ t('skills.refresh') }}</el-button>
          <el-button type="primary" @click="openDialog(null)">{{ t('skills.add') }}</el-button>
        </div>
      </div>
    </template>

    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" />

    <el-table v-loading="loading" :data="skills" row-key="id" :empty-text="t('skills.empty')">
      <el-table-column prop="name" :label="t('skills.colName')" min-width="220" />
      <el-table-column :label="t('skills.colId')" min-width="280">
        <template #default="{ row }">
          <code>{{ row.id }}</code>
        </template>
      </el-table-column>
      <el-table-column :label="t('skills.colActions')" width="140">
        <template #default="{ row }">
          <el-button link type="primary" :disabled="submitting" @click="openDialog(row)">
            {{ t('skills.rename') }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-card>

  <el-dialog
    :model-value="dialogOpen"
    :title="renaming ? t('skills.renameTitle') : t('skills.addTitle')"
    width="min(460px, 95vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!submitting"
    :show-close="!submitting"
    @close="closeDialog"
  >
    <el-form label-position="top" :disabled="submitting" @submit.prevent="submit">
      <el-form-item :label="t('skills.nameLabel')" :error="nameError">
        <el-input
          v-model="name"
          maxlength="100"
          show-word-limit
          :placeholder="t('skills.namePlaceholder')"
          @input="nameError = ''"
        />
      </el-form-item>
    </el-form>
    <el-alert v-if="submitError" :title="submitError" type="error" :closable="false" />
    <div class="toolbar form-actions">
      <el-button :disabled="submitting" @click="closeDialog">{{ t('skills.cancel') }}</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">
        {{ renaming ? t('skills.renameSubmit') : t('skills.createSubmit') }}
      </el-button>
    </div>
  </el-dialog>
</template>

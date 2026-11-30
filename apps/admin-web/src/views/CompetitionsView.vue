<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { CompetitionDetailDto } from '@codestrike/contracts'
import { api } from '../api/runtime'
import { toElementFeedback } from '../api/error-feedback'
import { formatLocaleDate, t } from '../i18n'
import CompetitionEditor from './CompetitionEditor.vue'
import { usePage } from './use-page'

const search = ref('')
let query = ''
const pageSize = 20
const { items, offsets, nextOffset, loading, error, previous, next, refresh, reset } = usePage(async offset => {
  const rows = await api.listCompetitions(query, offset, pageSize + 1)
  return { items: rows.slice(0, pageSize), nextOffset: rows.length > pageSize ? offset + pageSize : null }
})
const editing = shallowRef<CompetitionDetailDto | null>(null)
const editorOpen = ref(false)
const busy = ref(false)

function filter() {
  query = search.value.trim()
  void reset()
}
function edit(row: CompetitionDetailDto | null) {
  editing.value = row
  editorOpen.value = true
}
async function saved() {
  editorOpen.value = false
  if (editing.value) await refresh()
  else {
    search.value = ''
    filter()
  }
}
async function remove(row: CompetitionDetailDto) {
  try {
    await ElMessageBox.confirm(t('competitions.deleteConfirm', { title: row.title }), t('competitions.deleteTitle'), {
      type: 'warning', confirmButtonText: t('competitions.delete'), cancelButtonText: t('competitions.deleteCancel'),
    })
  } catch { return }
  busy.value = true
  try {
    await api.deleteCompetition(row.id)
    ElMessage.success(t('competitions.deleted'))
  } catch (failure) {
    ElMessage(toElementFeedback(failure))
  } finally {
    await refresh()
    busy.value = false
  }
}
</script>

<template>
  <el-card class="panel" shadow="never">
    <template #header>
      <div class="panel__header"><h2>{{ t('competitions.heading') }}</h2>
        <div class="toolbar">
          <el-button @click="$router.push({ path: '/moderation', query: { queue: 'Competition', status: 'Pending' } })">{{ t('competitions.reviewSubmissions') }}</el-button>
          <el-button type="primary" @click="edit(null)">{{ t('competitions.create') }}</el-button>
        </div>
      </div>
    </template>
    <form class="toolbar section-tools" @submit.prevent="filter">
      <el-input v-model="search" clearable maxlength="200" :aria-label="t('competitions.searchPlaceholder')" :placeholder="t('competitions.searchPlaceholder')" @clear="filter" />
      <el-button native-type="submit">{{ t('competitions.search') }}</el-button>
      <el-button :loading="loading" @click="refresh">{{ t('competitions.refresh') }}</el-button>
    </form>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="items" row-key="id" :empty-text="t('competitions.empty')">
      <el-table-column prop="title" :label="t('competitions.colCompetition')" min-width="200" />
      <el-table-column prop="category" :label="t('competitions.colCategory')" min-width="110" />
      <el-table-column :label="t('competitions.colDeadline')" min-width="170"><template #default="{ row }">{{ formatLocaleDate(row.registrationDeadline) }}</template></el-table-column>
      <el-table-column :label="t('competitions.colPublication')" width="110"><template #default="{ row }"><el-tag :type="row.published ? 'success' : 'info'">{{ row.published ? t('competitions.published') : t('competitions.draft') }}</el-tag></template></el-table-column>
      <el-table-column :label="t('competitions.colActions')" width="155"><template #default="{ row }">
        <el-button link type="primary" :disabled="busy" @click="edit(row)">{{ t('competitions.viewEdit') }}</el-button>
        <el-button link type="danger" :disabled="busy" @click="remove(row)">{{ t('competitions.delete') }}</el-button>
      </template></el-table-column>
    </el-table>
    <div class="toolbar pager">
      <el-button :disabled="loading || offsets.length === 1" @click="previous">{{ t('competitions.previous') }}</el-button>
      <span>{{ t('competitions.page', { page: offsets.length }) }}</span>
      <el-button :disabled="loading || nextOffset === null" @click="next">{{ t('competitions.next') }}</el-button>
    </div>
  </el-card>
  <CompetitionEditor v-if="editorOpen" :record="editing" @close="editorOpen = false" @saved="saved" />
</template>

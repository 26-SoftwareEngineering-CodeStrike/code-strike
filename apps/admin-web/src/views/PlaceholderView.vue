<script setup lang="ts">
import { t } from '../i18n'
</script>

<template>
  <el-empty :description="t('placeholder.description')">
    <el-tag effect="plain">{{ t('placeholder.tag') }}</el-tag>
  </el-empty>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label: string; tone?: 'positive' | 'warning' | 'danger' | 'neutral' | 'info' }>(), { tone: 'neutral' })
</script>

<template><text class="badge" :class="`badge--${tone}`">{{ label }}</text></template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 4px 11px;
  border: 1px solid var(--m3-outline-variant);
  border-radius: 999px;
  color: var(--m3-on-surface-soft);
  background: var(--m3-surface-container-high);
  font-size: 12px;
  font-weight: 750;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.badge--positive { color: var(--m3-on-success-container); background: var(--m3-success-container); border-color: var(--m3-success-border); }
.badge--warning { color: var(--m3-on-warning-container); background: var(--m3-warning-container); border-color: var(--m3-warning-border); }
.badge--danger { color: var(--m3-on-danger-container); background: var(--m3-danger-container); border-color: var(--m3-danger-border); }
.badge--info { color: var(--m3-on-primary-container); background: var(--m3-primary-container); border-color: var(--m3-primary-border); }
</style>

import {
  ElAlert,
  ElAside,
  ElButton,
  ElCard,
  ElConfigProvider,
  ElContainer,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElHeader,
  ElInput,
  ElLoading,
  ElMain,
  ElMenu,
  ElMenuItem,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import type { App, Component } from 'vue'

// Registering only the components the admin screens use lets the bundler drop the
// rest of Element Plus, which the previous `app.use(ElementPlus)` prevented.
// CompetitionEditor imports its own heavier components locally so they stay out of
// this shared vendor chunk.
//
// This module is the single place that reaches into `element-plus`, so the exact
// registration surface is observable from a test instead of being buried in the
// side effects of `main.ts`.
const components: Component[] = [
  ElAlert,
  ElAside,
  ElButton,
  ElCard,
  ElConfigProvider,
  ElContainer,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElHeader,
  ElInput,
  ElMain,
  ElMenu,
  ElMenuItem,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
]

export function registerElementPlus(app: App): void {
  for (const component of components) {
    app.component((component as { name: string }).name, component)
  }
  // `v-loading` is a directive, so it needs the plugin rather than a component slot.
  app.use(ElLoading)
}

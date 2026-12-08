import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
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
import 'element-plus/dist/index.css'
import { router } from './router'

// Registering only the components the admin screens use lets the bundler drop
// the rest of Element Plus, which the previous `app.use(ElementPlus)` prevented.
// CompetitionEditor imports its own heavier components locally so they stay out
// of this shared vendor chunk.
const components = [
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

const app = createApp(App)
for (const component of components) app.component(component.name!, component)
app.use(ElLoading).use(router).mount('#app')

import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import 'element-plus/dist/index.css'
import './styles/glass.css'
import { registerElementPlus } from './element-plus-registration'
import { router } from './router'

const app = createApp(App)
registerElementPlus(app)
app.use(router).mount('#app')

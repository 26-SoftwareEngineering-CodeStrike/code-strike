import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Element Plus and its runtime dependencies stay in one vendor chunk,
            // so the application entry and the lazily loaded routes stay small.
            // Splitting this chunk by size broke module initialisation at runtime.
            {
              name: 'element-plus',
              test: /node_modules[\\/](?:element-plus|@element-plus[\\/]icons-vue|@ctrl[\\/]tinycolor|@floating-ui[\\/]dom|@popperjs[\\/]core|@vueuse[\\/]core|async-validator|dayjs|lodash-es|lodash-unified|memoize-one|normalize-wheel-es)[\\/]/,
              priority: 20,
              entriesAware: true,
            },
            { name: 'vue-vendor', test: /node_modules[\\/](?:vue|vue-router|@vue)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
})

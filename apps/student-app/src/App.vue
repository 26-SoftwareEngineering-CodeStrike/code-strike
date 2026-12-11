<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { createStudentApiClient } from './api/client'
import { initTheme } from './theme/index'

onLaunch(() => {
  initTheme()
  // A stored bearer token is checked against the API so a reload keeps the
  // session. Mock mode keeps the deterministic Assignment 4 prototype.
  createStudentApiClient()
    .restoreSession()
    .catch(() => undefined)
})
</script>

<style>
@import "./styles/tokens.css";
@import "./styles/glass.css";
@import "./styles/m3-expressive.css";

page {
  min-height: 100%;
  background: var(--m3-surface);
  color: var(--m3-on-surface);
  font-family: "Plus Jakarta Sans", "PingFang SC", "HarmonyOS Sans SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 16px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
view, text, button, input, textarea, scroll-view { box-sizing: border-box; }
textarea { width: 100%; max-width: 100%; }
button, input, textarea { font: inherit; }
button {
  min-height: 44px;
  transition:
    transform var(--m3-dur-spatial) var(--m3-spring-spatial),
    border-radius var(--m3-dur-spatial) var(--m3-spring-spatial),
    background-color var(--m3-dur-fast) var(--m3-spring-effects),
    color var(--m3-dur-fast) var(--m3-spring-effects),
    border-color var(--m3-dur-fast) var(--m3-spring-effects),
    box-shadow var(--m3-dur-fast) var(--m3-spring-effects),
    opacity var(--m3-dur-fast) var(--m3-spring-effects);
}
button, uni-button { display: flex; align-items: center; justify-content: center; }
button:active { transform: scale(0.968); }
button::after { border: 0; }
.uni-input-placeholder, .uni-textarea-placeholder { color: var(--m3-on-surface-subtle); }
.page-shell { min-height: 100vh; min-height: 100dvh; background: var(--m3-surface); }
@media (min-width: 680px) {
  page { background: var(--m3-surface-dim); }
  .page-shell {
    max-width: 1120px;
    margin: 0 auto;
    border-right: 1px solid var(--m3-outline-variant);
    border-left: 1px solid var(--m3-outline-variant);
    box-shadow: var(--m3-shadow-elevated);
  }
}
</style>

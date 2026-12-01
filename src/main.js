import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import { initAuth } from './composables/useAuth'
import { toast } from './lib/toast'
import './style.css'

initAuth().catch((e) => toast(`Google sign-in failed: ${e.message}`, { type: 'error' }))
createApp(App).use(router).mount('#app')

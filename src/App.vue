<script setup>
import { isConfigured } from './lib/supabase'
import Toasts from './components/Toasts.vue'
</script>

<template>
  <div v-if="!isConfigured" class="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
    Supabase is not configured. Copy <code>.env.example</code> to <code>.env</code> and fill in
    <code>VITE_SUPABASE_URL</code> &amp; <code>VITE_SUPABASE_ANON_KEY</code>.
  </div>
  <RouterView />
  <Toasts />
</template>

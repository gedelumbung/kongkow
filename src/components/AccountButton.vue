<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { user, accountName, accountAvatar, googleLoginEnabled, authReady, signInWithGoogle, signOut } from '../composables/useAuth'
import { initials, avatarColor } from '../lib/avatar'
import { toast } from '../lib/toast'
import Spinner from './Spinner.vue'

/** Tombol "Sign in with Google" / avatar akun + menu keluar. */
defineProps({ compact: Boolean })
const menuOpen = ref(false)
const signingIn = ref(false)
const close = () => (menuOpen.value = false)
// Kembali dari halaman Google lewat tombol Back (bfcache) → hentikan spinner.
const onPageShow = (e) => e.persisted && (signingIn.value = false)
onMounted(() => {
  document.addEventListener('click', close)
  window.addEventListener('pageshow', onPageShow)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', close)
  window.removeEventListener('pageshow', onPageShow)
})

async function login() {
  signingIn.value = true
  try {
    await signInWithGoogle() // berlanjut dengan redirect ke Google; spinner tetap tampil sampai halaman berganti
  } catch (e) {
    signingIn.value = false
    toast(e.message || 'Could not sign in with Google', { type: 'error' })
  }
}
async function logout() {
  menuOpen.value = false
  try {
    await signOut()
    toast('Signed out')
  } catch (e) {
    toast(e.message, { type: 'error' })
  }
}
</script>

<template>
  <template v-if="googleLoginEnabled && authReady">
    <div v-if="user" class="relative" @click.stop>
      <button type="button" class="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm text-slate-700 hover:bg-slate-100" :title="user.email" @click="menuOpen = !menuOpen">
        <img v-if="accountAvatar" :src="accountAvatar" alt="" class="size-7 rounded-full" referrerpolicy="no-referrer" />
        <span v-else class="flex size-7 items-center justify-center rounded-full text-xs font-medium text-white" :style="{ backgroundColor: avatarColor(user.id) }">
          {{ initials(accountName) }}
        </span>
        <span v-if="!compact" class="max-w-40 truncate">{{ accountName }}</span>
      </button>
      <div v-if="menuOpen" class="absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-xl">
        <div class="border-b border-slate-100 px-4 py-2">
          <p class="truncate font-medium text-slate-900">{{ accountName }}</p>
          <p class="truncate text-xs text-slate-500">{{ user.email }}</p>
        </div>
        <button type="button" class="w-full px-4 py-2.5 text-left text-slate-700 hover:bg-slate-50" @click="logout">Sign out</button>
      </div>
    </div>
    <button v-else type="button" class="btn-outline gap-2 px-4 py-2" :disabled="signingIn" @click="login">
      <Spinner v-if="signingIn" :size="16" />
      <svg v-else viewBox="0 0 48 48" class="size-4" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {{ compact ? 'Sign in' : 'Sign in with Google' }}
    </button>
  </template>
</template>

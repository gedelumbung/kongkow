import { ref, computed } from 'vue'
import { supabase, isConfigured } from '../lib/supabase'
import { displayName, NAME_MAX } from './useGuest'

/**
 * Login Google opsional (Supabase Auth). Mode tamu tetap jalan tanpa login;
 * akun hanya dipakai untuk mengisi nama tampilan otomatis di perangkat mana pun.
 * Identitas LiveKit tetap guest_id per browser (dua perangkat satu akun tidak saling tendang).
 */
export const googleLoginEnabled = isConfigured && import.meta.env.VITE_ENABLE_GOOGLE_LOGIN === 'true'

const PENDING_KEY = 'kongkow_oauth_pending'
export const user = ref(null)
export const authReady = ref(!googleLoginEnabled)

export const accountName = computed(() => {
  const m = user.value?.user_metadata || {}
  return (m.full_name || m.name || user.value?.email?.split('@')[0] || '').trim().slice(0, NAME_MAX)
})
export const accountAvatar = computed(() => user.value?.user_metadata?.avatar_url || user.value?.user_metadata?.picture || null)

function applySession(session) {
  user.value = session?.user ?? null
  if (!user.value) return
  let justSignedIn = false
  try {
    justSignedIn = sessionStorage.getItem(PENDING_KEY) === '1'
    sessionStorage.removeItem(PENDING_KEY)
  } catch {}
  // Baru login → pakai nama Google; selain itu jangan timpa nama yang sudah diubah pengguna.
  if (accountName.value && (justSignedIn || !displayName.value.trim())) displayName.value = accountName.value
}

/** Hapus ?code=/?error= dari URL setelah redirect OAuth (tanpa mengganggu state Vue Router). */
function cleanUrl() {
  const url = new URL(window.location.href)
  const keys = ['code', 'error', 'error_code', 'error_description']
  if (!keys.some((k) => url.searchParams.has(k))) return null
  const err = url.searchParams.get('error_description')
  keys.forEach((k) => url.searchParams.delete(k))
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return err
}

let initPromise = null
export function initAuth() {
  if (!googleLoginEnabled) return Promise.resolve()
  initPromise ??= (async () => {
    supabase.auth.onAuthStateChange((_event, session) => applySession(session))
    const { data } = await supabase.auth.getSession() // menukar ?code= hasil redirect (PKCE)
    applySession(data.session)
    const err = cleanUrl()
    authReady.value = true
    if (err) throw new Error(err)
  })()
  return initPromise
}

export async function signInWithGoogle() {
  try {
    sessionStorage.setItem(PENDING_KEY, '1')
  } catch {}
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  })
  if (error) throw error
}

export async function signOut() {
  await supabase.auth.signOut()
  user.value = null
}

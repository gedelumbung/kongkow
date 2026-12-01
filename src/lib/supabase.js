import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && anonKey)

// Sesi login hanya ada bila pengguna memilih Sign in with Google (opsional).
// Tamu tetap memakai anon key; RPC & grant berlaku sama untuk anon dan authenticated.
const withAuth = import.meta.env.VITE_ENABLE_GOOGLE_LOGIN === 'true'
export const supabase = isConfigured
  ? createClient(url, anonKey, {
      auth: withAuth
        ? { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
        : { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
    })
  : null

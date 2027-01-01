<script setup>
import { toasts, dismissToast } from '../lib/toast'
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 top-[var(--toast-top,1.0rem)] z-[100] flex flex-col items-center gap-2 px-4">
    <TransitionGroup
      enter-from-class="opacity-0 -translate-y-2"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-200"
      leave-active-class="transition duration-200"
    >
      <div
        v-for="t in toasts"
        :key="t.id"
        class="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-3 text-sm shadow-lg"
        :class="t.type === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white ring-1 ring-white/10'"
        role="status"
        @click="dismissToast(t.id)"
      >
        {{ t.message }}
      </div>
    </TransitionGroup>
  </div>
</template>

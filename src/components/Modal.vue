<script setup>
import { onMounted, onBeforeUnmount } from 'vue'
import Icon from './Icon.vue'

defineProps({ title: String, dark: Boolean, wide: Boolean })
const emit = defineEmits(['close'])
const onKey = (e) => e.key === 'Escape' && emit('close')
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" @click.self="emit('close')">
      <div
        class="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl p-6 shadow-2xl sm:rounded-2xl"
        :class="[dark ? 'bg-slate-900 text-slate-100 ring-1 ring-white/10' : 'bg-white text-slate-900', wide ? 'sm:max-w-lg' : 'sm:max-w-md']"
        role="dialog"
        aria-modal="true"
      >
        <div class="mb-4 flex items-start justify-between gap-4">
          <h2 class="text-lg font-semibold">{{ title }}</h2>
          <button class="-m-1 rounded-full p-1 opacity-60 hover:opacity-100" aria-label="Close" @click="emit('close')">
            <Icon name="x" />
          </button>
        </div>
        <slot />
      </div>
    </div>
  </Teleport>
</template>

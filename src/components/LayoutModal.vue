<script setup>
import Modal from './Modal.vue'

/** Pilihan layout ala Meet: Auto / Tiled / Spotlight / Sidebar. Disimpan per browser. */
defineProps({ modelValue: { type: String, required: true } })
const emit = defineEmits(['update:modelValue', 'close'])

const OPTIONS = [
  { id: 'auto', label: 'Auto', hint: 'Grid, switching to a stage when someone presents' },
  { id: 'tiled', label: 'Tiled', hint: 'Everyone in a grid, presentations included' },
  { id: 'spotlight', label: 'Spotlight', hint: 'Only the presentation or active speaker' },
  { id: 'sidebar', label: 'Sidebar', hint: 'Presentation or active speaker, others on the side' },
]
</script>

<template>
  <Modal title="Change layout" dark @close="emit('close')">
    <div class="grid gap-2 sm:grid-cols-2">
      <button
        v-for="o in OPTIONS"
        :key="o.id"
        type="button"
        class="flex flex-col gap-2 rounded-xl p-3 text-left ring-1 transition"
        :class="modelValue === o.id ? 'bg-brand-400/10 ring-brand-400' : 'ring-white/10 hover:bg-white/5'"
        @click="emit('update:modelValue', o.id)"
      >
        <!-- Mini preview -->
        <div class="flex aspect-video w-full gap-1 rounded-md bg-slate-950 p-1.5">
          <template v-if="o.id === 'tiled' || o.id === 'auto'">
            <div class="grid flex-1 grid-cols-3 gap-1">
              <span v-for="i in 6" :key="i" class="rounded-sm" :class="o.id === 'tiled' && i === 1 ? 'bg-brand-400/70' : 'bg-slate-600'" />
            </div>
          </template>
          <template v-else>
            <span class="flex-1 rounded-sm bg-brand-400/70" />
            <div v-if="o.id === 'sidebar'" class="flex w-1/4 flex-col gap-1">
              <span v-for="i in 3" :key="i" class="flex-1 rounded-sm bg-slate-600" />
            </div>
          </template>
        </div>
        <div>
          <p class="text-sm font-medium" :class="modelValue === o.id ? 'text-brand-400' : 'text-slate-100'">{{ o.label }}</p>
          <p class="text-xs text-slate-400">{{ o.hint }}</p>
        </div>
      </button>
    </div>
  </Modal>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import {
  BG_MODES, BG_PRESETS, presetUrl, backgroundMode, customBackgrounds,
  loadCustomBackgrounds, addCustomBackground, removeCustomBackground,
} from '../lib/background'
import { toast } from '../lib/toast'
import Icon from './Icon.vue'
import Spinner from './Spinner.vue'

/**
 * Grid pilihan background kamera: Off, blur, gambar bawaan, dan gambar upload sendiri
 * (disimpan di browser ini saja). Dipakai di pre-join (terang) dan Settings (gelap).
 */
defineProps({ dark: Boolean, busy: Boolean })
const emit = defineEmits(['select'])

const fileInput = ref(null)
const uploading = ref(false)
onMounted(loadCustomBackgrounds)

async function onFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  uploading.value = true
  try {
    emit('select', await addCustomBackground(file))
  } catch (err) {
    toast(err.message || 'Could not add this image', { type: 'error' })
  } finally {
    uploading.value = false
  }
}

async function remove(id) {
  if (backgroundMode.value === `custom:${id}`) emit('select', 'off')
  try {
    await removeCustomBackground(id)
  } catch {
    toast('Could not remove this image', { type: 'error' })
  }
}
</script>

<template>
  <div class="grid grid-cols-4 gap-2">
    <!-- Off & blur -->
    <button
      v-for="m in BG_MODES"
      :key="m.id"
      type="button"
      class="tile"
      :class="[dark ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-600', backgroundMode === m.id && 'tile-active']"
      :title="m.label"
      :disabled="busy"
      @click="emit('select', m.id)"
    >
      <Icon v-if="m.id === 'off'" name="x" :size="18" />
      <span v-else class="relative flex items-center justify-center">
        <Icon name="user" :size="20" :class="m.id === 'blur' ? 'blur-[2px]' : 'blur-[1px]'" />
      </span>
      <span class="text-[10px] leading-tight">{{ m.label }}</span>
    </button>

    <!-- Gambar bawaan -->
    <button
      v-for="p in BG_PRESETS"
      :key="p.id"
      type="button"
      class="tile overflow-hidden"
      :class="backgroundMode === `img:${p.id}` && 'tile-active'"
      :title="p.label"
      :disabled="busy"
      @click="emit('select', `img:${p.id}`)"
    >
      <img :src="presetUrl(p.id)" :alt="p.label" class="absolute inset-0 size-full object-cover" loading="lazy" />
    </button>

    <!-- Gambar upload sendiri -->
    <div v-for="c in customBackgrounds" :key="c.id" class="group relative">
      <button
        type="button"
        class="tile w-full overflow-hidden"
        :class="backgroundMode === `custom:${c.id}` && 'tile-active'"
        title="Your image"
        :disabled="busy"
        @click="emit('select', `custom:${c.id}`)"
      >
        <img :src="c.url" alt="Your image" class="absolute inset-0 size-full object-cover" />
      </button>
      <button
        type="button"
        class="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-slate-900 text-white ring-2 sm:hidden sm:group-hover:flex"
        :class="dark ? 'ring-slate-800' : 'ring-white'"
        title="Remove this image"
        @click="remove(c.id)"
      >
        <Icon name="x" :size="12" />
      </button>
    </div>

    <!-- Upload -->
    <button
      type="button"
      class="tile border border-dashed"
      :class="dark ? 'border-white/25 text-slate-300 hover:bg-white/5' : 'border-slate-300 text-slate-500 hover:bg-slate-50'"
      title="Upload your own image (stays in this browser)"
      :disabled="busy || uploading"
      @click="fileInput.click()"
    >
      <Spinner v-if="uploading" :size="16" />
      <Icon v-else name="plus" :size="18" />
      <span class="text-[10px] leading-tight">Upload</span>
    </button>
    <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="onFile" />
  </div>
</template>

<style scoped>
.tile {
  position: relative;
  display: flex;
  aspect-ratio: 16 / 9;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border-radius: 0.5rem;
  outline: 2px solid transparent;
  outline-offset: 1px;
  transition: outline-color 0.15s, transform 0.15s;
}
.tile:hover:not(:disabled) {
  transform: scale(1.04);
}
.tile:disabled {
  opacity: 0.6;
}
.tile-active {
  outline-color: var(--color-brand-400);
}
</style>

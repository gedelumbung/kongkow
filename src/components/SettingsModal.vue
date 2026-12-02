<script setup>
import { ref, onMounted } from 'vue'
import { Room } from 'livekit-client'
import { toast } from '../lib/toast'
import Modal from './Modal.vue'
import Spinner from './Spinner.vue'
import { backgroundMode, backgroundSupported } from '../lib/background'
import BackgroundPicker from './BackgroundPicker.vue'

const props = defineProps({
  room: { type: Object, required: true },
  switchDevice: { type: Function, required: true },
  setBackground: { type: Function, required: true },
})
const canBlur = backgroundSupported()
const bgBusy = ref(false)
async function changeBackground(mode) {
  if (bgBusy.value || mode === backgroundMode.value) return
  bgBusy.value = true
  try {
    await props.setBackground(mode)
  } catch (e) {
    toast(e.message || 'Could not apply the background', { type: 'error' })
  } finally {
    bgBusy.value = false
  }
}
const emit = defineEmits(['close'])

const KINDS = [
  { kind: 'audioinput', label: 'Microphone' },
  { kind: 'audiooutput', label: 'Speaker' },
  { kind: 'videoinput', label: 'Camera' },
]
const devices = ref({})
const active = ref({})

onMounted(async () => {
  for (const { kind } of KINDS) {
    devices.value[kind] = (await Room.getLocalDevices(kind, false).catch(() => [])).filter((d) => d.deviceId)
    active.value[kind] = props.room.getActiveDevice(kind) || 'default'
  }
})

async function change(kind, id) {
  try {
    await props.switchDevice(kind, id)
    active.value[kind] = id
  } catch (e) {
    toast(`Could not switch device: ${e.message}`, { type: 'error' })
  }
}
</script>

<template>
  <Modal title="Settings" dark @close="emit('close')">
    <div class="space-y-4">
      <div v-if="canBlur">
        <span class="mb-1 flex items-center gap-2 text-sm text-slate-300">Background <Spinner v-if="bgBusy" :size="14" /></span>
        <BackgroundPicker dark :busy="bgBusy" @select="changeBackground" />
        <p class="mt-2 text-xs text-slate-500">Applies to your camera and runs on your device, so it uses more CPU. Uploaded images stay in this browser.</p>
      </div>
      <template v-for="k in KINDS" :key="k.kind">
        <label v-if="devices[k.kind]?.length" class="block">
          <span class="mb-1 block text-sm text-slate-300">{{ k.label }}</span>
          <select class="input-dark" :value="active[k.kind]" @change="change(k.kind, $event.target.value)">
            <option v-for="(d, i) in devices[k.kind]" :key="d.deviceId" :value="d.deviceId" class="bg-slate-900">
              {{ d.label || `${k.label} ${i + 1}` }}
            </option>
          </select>
        </label>
      </template>
      <p class="text-xs text-slate-500">Speaker selection is only supported in desktop Chrome/Edge.</p>
    </div>
  </Modal>
</template>

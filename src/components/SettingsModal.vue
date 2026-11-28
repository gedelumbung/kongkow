<script setup>
import { ref, onMounted } from 'vue'
import { Room } from 'livekit-client'
import { toast } from '../lib/toast'
import Modal from './Modal.vue'

const props = defineProps({ room: { type: Object, required: true }, switchDevice: { type: Function, required: true } })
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
  <Modal title="Device settings" dark @close="emit('close')">
    <div class="space-y-4">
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

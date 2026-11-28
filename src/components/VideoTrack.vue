<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  track: { type: Object, default: null },
  mirror: { type: Boolean, default: false },
  fit: { type: String, default: 'cover' },
})
const el = ref(null)

function attach(t) {
  if (t && el.value) t.attach(el.value)
}
function detach(t) {
  if (t && el.value) t.detach(el.value)
}

onMounted(() => attach(props.track))
watch(
  () => props.track,
  (t, old) => {
    detach(old)
    attach(t)
  },
)
onBeforeUnmount(() => detach(props.track))
defineExpose({ el })
</script>

<template>
  <video
    ref="el"
    autoplay
    playsinline
    muted
    class="h-full w-full bg-black"
    :class="[mirror && '-scale-x-100', fit === 'contain' ? 'object-contain' : 'object-cover']"
  />
</template>

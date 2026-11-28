<script setup>
defineProps({ reactions: { type: Array, required: true } })
</script>

<template>
  <div class="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true">
    <div
      v-for="r in reactions"
      :key="r.id"
      class="reaction-float absolute bottom-24 flex flex-col items-center"
      :style="{ left: `${r.left}%`, '--drift': `${r.drift}px` }"
    >
      <span class="text-4xl drop-shadow-lg">{{ r.emoji }}</span>
      <span class="mt-0.5 max-w-28 truncate rounded-full bg-black/50 px-2 text-[11px] text-white">{{ r.name }}</span>
    </div>
  </div>
</template>

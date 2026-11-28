<script setup>
import Icon from './Icon.vue'

// Decorative mock of a KongKow call shown next to the home form.
const people = [
  { name: 'Sari', initials: 'S', color: '#be185d', speaking: true },
  { name: 'Budi', initials: 'B', color: '#0369a1', muted: true },
  { name: 'Ayu', initials: 'A', color: '#7c3aed', hand: true },
  { name: 'You', initials: 'Y', color: '#0f766e' },
]
</script>

<template>
  <div class="relative w-full max-w-lg select-none" aria-hidden="true">
    <!-- Soft glow -->
    <div class="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100 via-white to-amber-50 blur-2xl" />

    <!-- Call window -->
    <div class="overflow-hidden rounded-3xl bg-ink p-3 shadow-2xl ring-1 ring-black/5">
      <div class="mb-3 flex items-center justify-between px-1">
        <div class="flex gap-1.5">
          <span class="size-2.5 rounded-full bg-red-400/80" />
          <span class="size-2.5 rounded-full bg-amber-400/80" />
          <span class="size-2.5 rounded-full bg-emerald-400/80" />
        </div>
        <span class="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">kgw-rapt-pagi</span>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div
          v-for="p in people"
          :key="p.name"
          class="relative flex aspect-video items-center justify-center rounded-xl bg-slate-800"
          :class="p.speaking && 'ring-[3px] ring-brand-400'"
        >
          <div
            class="flex size-12 items-center justify-center rounded-full text-lg font-medium text-white"
            :class="p.speaking && 'motion-safe:animate-pulse'"
            :style="{ backgroundColor: p.color }"
          >
            {{ p.initials }}
          </div>

          <span v-if="p.hand" class="absolute left-2 top-2 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">✋ 1</span>

          <!-- Audio level bars for the active speaker -->
          <div v-if="p.speaking" class="absolute right-2 top-2 flex h-3.5 items-end gap-0.5">
            <span v-for="i in 3" :key="i" class="hero-bar w-1 rounded-full bg-brand-400" :style="{ animationDelay: `${i * 0.15}s` }" />
          </div>

          <div class="absolute bottom-1.5 left-1.5 flex items-center gap-1">
            <span v-if="p.muted" class="flex size-4 items-center justify-center rounded-full bg-black/50 text-white"><Icon name="mic-off" :size="9" /></span>
            <span class="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-white">{{ p.name }}</span>
          </div>
        </div>
      </div>

      <!-- Control bar -->
      <div class="mt-3 flex items-center justify-center gap-2">
        <span class="flex size-8 items-center justify-center rounded-full bg-slate-700 text-white"><Icon name="mic" :size="14" /></span>
        <span class="flex size-8 items-center justify-center rounded-full bg-slate-700 text-white"><Icon name="video" :size="14" /></span>
        <span class="flex size-8 items-center justify-center rounded-full bg-brand-400 text-ink"><Icon name="screen" :size="14" /></span>
        <span class="flex size-8 items-center justify-center rounded-full bg-slate-700 text-white"><Icon name="smile" :size="14" /></span>
        <span class="flex h-8 w-11 items-center justify-center rounded-full bg-red-600 text-white"><Icon name="phone" :size="14" /></span>
      </div>
    </div>

    <!-- Floating reactions -->
    <span class="hero-float absolute -top-4 right-10 text-3xl">🎉</span>
    <span class="hero-float absolute right-2 top-10 text-2xl" style="animation-delay: 1.2s">👏</span>
    <span class="hero-float absolute -right-4 top-24 text-2xl" style="animation-delay: 2.1s">❤️</span>

    <!-- Chat bubble -->
    <div class="absolute -bottom-20 -left-8 w-52 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-slate-200">
      <div class="flex items-center gap-2">
        <span class="flex size-6 items-center justify-center rounded-full bg-[#be185d] text-[10px] font-medium text-white">S</span>
        <span class="text-xs font-medium text-slate-900">Sari</span>
        <span class="text-[10px] text-slate-400">now</span>
      </div>
      <p class="mt-1.5 text-xs text-slate-600">Slides are here 👉 <span class="text-brand-700 underline">kongkow.app/deck</span></p>
    </div>

    <!-- Invite pill -->
    <div class="absolute -right-3 -bottom-3 flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-lg ring-1 ring-slate-200">
      <Icon name="link" :size="13" class="text-brand-700" /> Link copied
    </div>
  </div>
</template>

<style scoped>
@keyframes hero-bar {
  0%, 100% { height: 30%; }
  50% { height: 100%; }
}
.hero-bar { height: 30%; animation: hero-bar 0.9s ease-in-out infinite; }

@keyframes hero-float {
  0%, 100% { transform: translateY(0) rotate(-4deg); }
  50% { transform: translateY(-10px) rotate(4deg); }
}
.hero-float { animation: hero-float 3.2s ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
  .hero-bar, .hero-float { animation: none; }
  .hero-bar { height: 70%; }
}
</style>

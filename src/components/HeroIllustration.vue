<script setup>
import Icon from './Icon.vue'

// Decorative mock of a KongKow call shown next to the home form.
// Every participant is a small inline-SVG character (no photos).
const SKIN = ['#f1c7a3', '#d9a07a', '#b97a56', '#8d5a3b', '#5e3b26']

const people = [
  { name: 'Raka', skin: 1, hair: 'short', hairColor: '#1f1a17', shirt: '#2563eb', bg: '#e7e2d8', prop: 'shelf', glasses: true },
  { name: 'Nadia', skin: 0, hair: 'long', hairColor: '#2a1d16', shirt: '#f97316', bg: '#dfe7ec', prop: 'window', speaking: true },
  { name: 'Putri', skin: 2, hair: 'hijab', hairColor: '#0f766e', shirt: '#0f766e', bg: '#efe6dc', prop: 'plant' },
  { name: 'Dimas', skin: 3, hair: 'curly', hairColor: '#17110d', shirt: '#475569', bg: '#d9dfe6', prop: 'frame', beard: true, muted: true },
  { name: 'Wulan', skin: 1, hair: 'bun', hairColor: '#4a2c1d', shirt: '#be185d', bg: '#ece4ef', prop: 'lamp', hand: true },
  { name: 'Bagus', skin: 4, hair: 'bald', hairColor: '#000', shirt: '#334155', bg: '#e5e0d6', prop: 'shelf', glasses: true },
  { name: 'Citra', skin: 0, hair: 'long', hairColor: '#8a5a2b', shirt: '#7c3aed', bg: '#e2ebe4', prop: 'plant', glasses: true },
  { name: 'Yoga', skin: 2, hair: 'short', hairColor: '#2b211a', shirt: '#16a34a', bg: '#dee4ee', prop: 'window', muted: true },
  { name: 'Sinta', skin: 3, hair: 'curly', hairColor: '#20140e', shirt: '#eab308', bg: '#efe3dc', prop: 'frame', mobileHidden: true },
  { name: 'Arif', skin: 1, hair: 'short', hairColor: '#3b2a20', shirt: '#0891b2', bg: '#e6e6e6', prop: 'lamp', beard: true, mobileHidden: true },
  { name: 'Maya', skin: 4, hair: 'hijab', hairColor: '#be185d', shirt: '#be185d', bg: '#e3e9e2', prop: 'shelf', mobileHidden: true },
  { name: 'You', skin: 2, hair: 'bun', hairColor: '#1f1a17', shirt: '#0d9488', bg: '#dfe6ea', prop: 'plant', mobileHidden: true },
].map((p) => ({ ...p, skinColor: SKIN[p.skin] }))
</script>

<template>
  <div class="relative w-full max-w-xl select-none" aria-hidden="true">
    <!-- Soft glow -->
    <div class="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100 via-white to-amber-50 blur-2xl" />

    <!-- Call window -->
    <div class="overflow-hidden rounded-2xl bg-ink p-2 shadow-2xl ring-1 ring-black/5 sm:p-2.5">
      <div class="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        <div
          v-for="p in people"
          :key="p.name"
          class="relative aspect-video overflow-hidden rounded-lg"
          :class="[p.speaking && 'ring-2 ring-brand-400', p.mobileHidden && 'hidden sm:block']"
        >
          <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" class="absolute inset-0 size-full">
            <!-- Room -->
            <rect width="160" height="90" :fill="p.bg" />
            <template v-if="p.prop === 'shelf'">
              <rect x="8" y="14" width="40" height="3" fill="#a8896b" />
              <rect x="8" y="38" width="40" height="3" fill="#a8896b" />
              <rect x="11" y="4" width="5" height="10" fill="#c2410c" opacity=".7" />
              <rect x="17" y="6" width="4" height="8" fill="#0369a1" opacity=".7" />
              <rect x="22" y="3" width="6" height="11" fill="#4d7c0f" opacity=".7" />
              <rect x="12" y="28" width="6" height="10" fill="#7c3aed" opacity=".6" />
              <rect x="19" y="30" width="4" height="8" fill="#b45309" opacity=".7" />
              <rect x="34" y="27" width="9" height="11" rx="2" fill="#94a3b8" opacity=".7" />
            </template>
            <template v-else-if="p.prop === 'window'">
              <rect x="112" y="8" width="40" height="44" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2" />
              <line x1="132" y1="8" x2="132" y2="52" stroke="#cbd5e1" stroke-width="2" />
              <line x1="112" y1="30" x2="152" y2="30" stroke="#cbd5e1" stroke-width="2" />
            </template>
            <template v-else-if="p.prop === 'plant'">
              <rect x="128" y="58" width="16" height="16" rx="2" fill="#c2410c" opacity=".75" />
              <ellipse cx="130" cy="48" rx="6" ry="12" fill="#4d7c0f" transform="rotate(-25 130 48)" />
              <ellipse cx="142" cy="46" rx="6" ry="13" fill="#65a30d" transform="rotate(20 142 46)" />
              <ellipse cx="136" cy="42" rx="5" ry="14" fill="#3f6212" />
            </template>
            <template v-else-if="p.prop === 'frame'">
              <rect x="14" y="10" width="30" height="22" rx="1" fill="#fff" stroke="#a8896b" stroke-width="2" />
              <path d="M17 29 L25 19 L31 25 L35 21 L41 29 Z" fill="#14b8a6" opacity=".6" />
            </template>
            <template v-else-if="p.prop === 'lamp'">
              <line x1="140" y1="0" x2="140" y2="14" stroke="#64748b" stroke-width="1.5" />
              <path d="M130 26 L134 14 L146 14 L150 26 Z" fill="#fbbf24" opacity=".85" />
              <ellipse cx="140" cy="27" rx="12" ry="3" fill="#fde68a" opacity=".6" />
            </template>

            <!-- Hair / hijab behind the head -->
            <path v-if="p.hair === 'long'" d="M58 40 Q58 16 80 16 Q102 16 102 40 L106 70 L54 70 Z" :fill="p.hairColor" />
            <path v-if="p.hair === 'hijab'" d="M55 44 Q55 13 80 13 Q105 13 105 44 L112 74 Q80 82 48 74 Z" :fill="p.hairColor" />

            <!-- Body -->
            <path d="M36 90 Q38 63 80 61 Q122 63 124 90 Z" :fill="p.shirt" />
            <rect x="73" y="50" width="14" height="13" rx="3" :fill="p.skinColor" />
            <path v-if="p.hair === 'hijab'" d="M60 60 Q80 72 100 60 L104 70 Q80 80 56 70 Z" :fill="p.hairColor" />

            <!-- Head -->
            <ellipse cx="80" cy="38" rx="17" ry="20" :fill="p.skinColor" />

            <!-- Hair in front -->
            <path v-if="p.hair === 'short' || p.hair === 'long'" d="M62 36 Q61 16 80 16 Q99 16 98 36 Q94 25 80 25 Q66 25 62 36 Z" :fill="p.hairColor" />
            <g v-else-if="p.hair === 'curly'" :fill="p.hairColor">
              <circle cx="66" cy="27" r="7" /><circle cx="74" cy="20" r="8" /><circle cx="86" cy="20" r="8" /><circle cx="94" cy="27" r="7" />
            </g>
            <g v-else-if="p.hair === 'bun'" :fill="p.hairColor">
              <circle cx="80" cy="13" r="7" />
              <path d="M63 34 Q62 18 80 18 Q98 18 97 34 Q92 24 80 24 Q68 24 63 34 Z" />
            </g>
            <path v-else-if="p.hair === 'hijab'" d="M62 30 Q80 14 98 30 Q90 22 80 22 Q70 22 62 30 Z" :fill="p.hairColor" opacity=".55" />

            <!-- Face -->
            <circle cx="73.5" cy="39" r="1.7" fill="#1e293b" />
            <circle cx="86.5" cy="39" r="1.7" fill="#1e293b" />
            <path :d="p.speaking ? 'M74 46 Q80 54 86 46 Z' : 'M74 47 Q80 52 86 47'" :fill="p.speaking ? '#7f1d1d' : 'none'" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round" />
            <path v-if="p.beard" d="M64 42 Q66 60 80 60 Q94 60 96 42 Q92 52 80 52 Q68 52 64 42 Z" :fill="p.hairColor" opacity=".85" />
            <g v-if="p.glasses" fill="none" stroke="#1e293b" stroke-width="1.4">
              <circle cx="73.5" cy="39" r="5" /><circle cx="86.5" cy="39" r="5" /><line x1="78.5" y1="39" x2="81.5" y2="39" />
            </g>
          </svg>

          <!-- Overlays -->
          <span v-if="p.hand" class="absolute left-1 top-1 rounded-full bg-amber-400 px-1 text-[9px] font-semibold leading-4 text-amber-950">✋</span>
          <div v-if="p.speaking" class="absolute right-1 top-1 flex h-4 items-end gap-px rounded-full bg-brand-500 px-1 py-0.5">
            <span v-for="i in 3" :key="i" class="hero-bar w-0.5 rounded-full bg-white" :style="{ animationDelay: `${i * 0.15}s` }" />
          </div>
          <span v-if="p.muted" class="absolute right-1 top-1 flex size-3.5 items-center justify-center rounded-full bg-black/50 text-white"><Icon name="mic-off" :size="8" /></span>
          <span class="absolute bottom-0.5 left-1 text-[9px] font-medium text-white [text-shadow:0_1px_2px_rgb(0_0_0/.8)]">{{ p.name }}</span>
        </div>
      </div>

      <!-- Bottom bar -->
      <div class="mt-2 flex items-center justify-between gap-2 px-1 pb-0.5">
        <span class="hidden truncate text-[11px] text-slate-300 sm:block sm:w-24">Weekly sync</span>
        <div class="flex flex-1 items-center justify-center gap-1.5 sm:flex-none">
          <span class="hero-ctrl"><Icon name="mic" :size="12" /></span>
          <span class="hero-ctrl"><Icon name="video" :size="12" /></span>
          <span class="hero-ctrl"><Icon name="hand" :size="12" /></span>
          <span class="hero-ctrl bg-brand-400! text-ink!"><Icon name="screen" :size="12" /></span>
          <span class="hero-ctrl"><Icon name="more" :size="12" /></span>
          <span class="flex h-7 w-10 items-center justify-center rounded-full bg-red-600 text-white"><Icon name="phone" :size="12" /></span>
        </div>
        <div class="hidden items-center justify-end gap-2.5 text-slate-300 sm:flex sm:w-24">
          <Icon name="info" :size="13" />
          <span class="relative"><Icon name="users" :size="13" /><span class="absolute -right-2 -top-2 rounded-full bg-brand-400 px-1 text-[8px] font-semibold leading-3 text-ink">12</span></span>
          <Icon name="chat" :size="13" />
        </div>
      </div>
    </div>

    <!-- Floating reactions -->
    <span class="hero-float absolute -top-5 right-12 text-3xl">🎉</span>
    <span class="hero-float absolute -right-4 top-16 text-2xl" style="animation-delay: 1.4s">👏</span>

    <!-- Invite pill -->
    <div class="absolute -bottom-4 -left-3 flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-lg ring-1 ring-slate-200">
      <Icon name="link" :size="13" class="text-brand-700" /> No sign-up · Just share the link
    </div>
  </div>
</template>

<style scoped>
.hero-ctrl {
  display: flex;
  width: 1.75rem;
  height: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: #334155;
  color: #fff;
}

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

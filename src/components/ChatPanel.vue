<script setup>
import { ref, watch, nextTick, onMounted } from 'vue'
import { linkify } from '../lib/linkify'
import Icon from './Icon.vue'

const props = defineProps({
  messages: { type: Array, required: true },
  myIdentity: String,
  myName: String,
  pinned: { type: Object, default: null }, // { message: { name, text, at } | null, by }
  canPin: Boolean, // host
})
const emit = defineEmits(['send', 'close', 'pin', 'unpin'])

const draft = ref('')
const list = ref(null)

const time = (ts) => new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
const isMine = (m) => (m.identity ? m.identity === props.myIdentity : m.name === props.myName)

async function scrollToBottom(force = false) {
  await nextTick()
  const el = list.value
  if (!el) return
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  if (force || nearBottom) el.scrollTop = el.scrollHeight
}
watch(() => props.messages.length, () => scrollToBottom())
onMounted(() => scrollToBottom(true))

function send() {
  if (!draft.value.trim()) return
  emit('send', draft.value)
  draft.value = ''
  scrollToBottom(true)
}
function onKey(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="flex items-center justify-between px-4 py-3">
      <h2 class="font-medium text-white">In-call messages</h2>
      <button class="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Close chat" @click="emit('close')"><Icon name="x" /></button>
    </div>
    <div v-if="pinned?.message" class="mx-4 mb-2 flex gap-2 rounded-xl bg-brand-400/10 px-3 py-2 ring-1 ring-brand-400/40">
      <Icon name="pin" :size="15" class="mt-0.5 shrink-0 text-brand-400" />
      <div class="min-w-0 flex-1 text-sm">
        <p class="text-xs text-brand-400">Pinned{{ pinned.by ? ` by ${pinned.by}` : '' }} · {{ pinned.message.name }}</p>
        <p class="line-clamp-3 whitespace-pre-wrap break-words text-slate-100">
          <template v-for="(part, i) in linkify(pinned.message.text)" :key="i">
            <a v-if="part.type === 'link'" :href="part.href" target="_blank" rel="noopener noreferrer nofollow" class="text-brand-400 underline hover:text-brand-100">{{ part.value }}</a>
            <template v-else>{{ part.value }}</template>
          </template>
        </p>
      </div>
      <button v-if="canPin" class="h-fit shrink-0 rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Unpin" @click="emit('unpin')">
        <Icon name="x" :size="14" />
      </button>
    </div>
    <p class="mx-4 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-400">
      Messages are visible to everyone and kept while the room is active.<template v-if="canPin"> Hover a message to pin it for everyone.</template>
    </p>

    <div ref="list" class="scrollbar-thin mt-2 flex-1 space-y-3 overflow-y-auto px-4 py-2">
      <p v-if="!messages.length" class="pt-8 text-center text-sm text-slate-500">No messages yet.</p>
      <div v-for="m in messages" :key="m.id" class="group text-sm">
        <div class="flex items-baseline gap-2">
          <span class="font-medium" :class="isMine(m) ? 'text-brand-400' : 'text-slate-100'">{{ isMine(m) ? 'You' : m.name }}</span>
          <span class="text-xs text-slate-500">{{ time(m.at) }}</span>
          <button
            v-if="canPin"
            class="ml-auto self-center rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-white/10 hover:text-white focus:opacity-100 group-hover:opacity-100"
            title="Pin for everyone"
            @click="emit('pin', m)"
          >
            <Icon name="pin" :size="13" />
          </button>
        </div>
        <p class="mt-0.5 whitespace-pre-wrap break-words text-slate-300">
          <template v-for="(part, i) in linkify(m.text)" :key="i">
            <a v-if="part.type === 'link'" :href="part.href" target="_blank" rel="noopener noreferrer nofollow" class="text-brand-400 underline hover:text-brand-100">{{ part.value }}</a>
            <template v-else>{{ part.value }}</template>
          </template>
        </p>
      </div>
    </div>

    <form class="m-3 flex items-end gap-2 rounded-2xl bg-white/5 p-1.5 ring-1 ring-white/10 focus-within:ring-brand-400" @submit.prevent="send">
      <textarea
        v-model="draft"
        rows="1"
        maxlength="2000"
        class="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-slate-500"
        placeholder="Send a message to everyone"
        @keydown="onKey"
      />
      <button class="flex size-9 items-center justify-center rounded-full text-brand-400 hover:bg-white/10 disabled:text-slate-600" :disabled="!draft.trim()" aria-label="Send">
        <Icon name="send" :size="18" />
      </button>
    </form>
  </div>
</template>

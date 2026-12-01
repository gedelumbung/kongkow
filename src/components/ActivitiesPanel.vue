<script setup>
import { ref, computed } from 'vue'
import { MAX_POLL_OPTIONS } from '../composables/useCollab'
import Icon from './Icon.vue'

/** Panel Activities: Polls, Q&A, dan pintu masuk ke whiteboard. */
const props = defineProps({
  collab: { type: Object, required: true },
  myIdentity: { type: String, required: true },
  isHost: Boolean,
  tab: { type: String, default: 'polls' },
  whiteboardOpen: Boolean,
})
const emit = defineEmits(['close', 'update:tab', 'toggle-whiteboard'])

// ---- Polls ----
const composing = ref(false)
const question = ref('')
const options = ref(['', ''])
const canLaunch = computed(() => question.value.trim() && options.value.filter((o) => o.trim()).length >= 2)
function launch() {
  if (!canLaunch.value) return
  props.collab.createPoll(question.value, options.value)
  question.value = ''
  options.value = ['', '']
  composing.value = false
}
const totals = (p) => {
  const counts = p.options.map(() => 0)
  for (const v of Object.values(p.votes)) if (counts[v] !== undefined) counts[v]++
  const total = counts.reduce((a, b) => a + b, 0)
  return { counts, total }
}
const myVote = (p) => p.votes[props.myIdentity]

// ---- Q&A ----
const draft = ref('')
function ask() {
  if (!draft.value.trim()) return
  props.collab.ask(draft.value)
  draft.value = ''
}
const upvoted = (q) => !!q.upvotes[props.myIdentity]
const upvoteCount = (q) => Object.keys(q.upvotes).length
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="flex items-center justify-between px-4 py-3">
      <h2 class="font-medium text-white">Activities</h2>
      <button class="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Close activities" @click="emit('close')"><Icon name="x" /></button>
    </div>

    <button
      type="button"
      class="mx-4 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5 text-left text-sm ring-1 ring-white/10 hover:bg-white/10"
      @click="emit('toggle-whiteboard')"
    >
      <span class="flex size-8 items-center justify-center rounded-lg bg-brand-400/15 text-brand-400"><Icon name="pencil" :size="17" /></span>
      <span class="flex-1">
        <span class="block font-medium text-slate-100">Whiteboard</span>
        <span class="block text-xs text-slate-400">{{ whiteboardOpen ? 'Close and go back to the call' : 'Draw together with everyone' }}</span>
      </span>
    </button>

    <div class="mx-4 mt-3 grid grid-cols-2 rounded-lg bg-white/5 p-1 text-sm">
      <button
        v-for="t in [{ id: 'polls', label: 'Polls', icon: 'poll' }, { id: 'qa', label: 'Q&A', icon: 'question' }]"
        :key="t.id"
        type="button"
        class="flex items-center justify-center gap-1.5 rounded-md py-1.5 transition"
        :class="tab === t.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'"
        @click="emit('update:tab', t.id)"
      >
        <Icon :name="t.icon" :size="15" /> {{ t.label }}
      </button>
    </div>

    <!-- POLLS -->
    <div v-if="tab === 'polls'" class="scrollbar-thin mt-3 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
      <template v-if="isHost">
        <button v-if="!composing" type="button" class="btn w-full bg-brand-400 text-ink hover:bg-brand-400/90" @click="composing = true">
          <Icon name="plus" :size="16" /> Start a poll
        </button>
        <form v-else class="space-y-2 rounded-xl bg-white/5 p-3 ring-1 ring-white/10" @submit.prevent="launch">
          <input v-model="question" class="input-dark" maxlength="200" placeholder="Ask a question" />
          <div v-for="(o, i) in options" :key="i" class="flex items-center gap-2">
            <input v-model="options[i]" class="input-dark" maxlength="100" :placeholder="`Option ${i + 1}`" />
            <button v-if="options.length > 2" type="button" class="rounded-full p-1.5 text-slate-400 hover:bg-white/10" aria-label="Remove option" @click="options.splice(i, 1)">
              <Icon name="x" :size="15" />
            </button>
          </div>
          <button v-if="options.length < MAX_POLL_OPTIONS" type="button" class="text-sm text-brand-400 hover:underline" @click="options.push('')">+ Add option</button>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="btn px-3 py-1.5 text-slate-300 hover:bg-white/10" @click="composing = false">Cancel</button>
            <button class="btn bg-brand-400 px-4 py-1.5 text-ink hover:bg-brand-400/90" :disabled="!canLaunch">Launch</button>
          </div>
        </form>
      </template>

      <p v-if="!collab.pollList.value.length" class="pt-6 text-center text-sm text-slate-500">
        {{ isHost ? 'No polls yet. Start one to get quick answers from everyone.' : 'No polls yet. The host can start one.' }}
      </p>

      <div v-for="p in collab.pollList.value" :key="p.id" class="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
        <div class="flex items-start gap-2">
          <p class="flex-1 text-sm font-medium text-slate-100">{{ p.question }}</p>
          <span v-if="p.closed" class="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">Ended</span>
        </div>
        <div class="mt-2 space-y-1.5">
          <template v-for="(o, i) in p.options" :key="i">
            <button
              v-if="myVote(p) === undefined && !p.closed"
              type="button"
              class="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10 hover:ring-brand-400"
              @click="collab.vote(p.id, i)"
            >
              {{ o }}
            </button>
            <div v-else class="relative overflow-hidden rounded-lg px-3 py-2 text-sm ring-1" :class="myVote(p) === i ? 'ring-brand-400' : 'ring-white/10'">
              <span
                class="absolute inset-y-0 left-0 transition-all"
                :class="myVote(p) === i ? 'bg-brand-400/25' : 'bg-white/10'"
                :style="{ width: `${totals(p).total ? (totals(p).counts[i] / totals(p).total) * 100 : 0}%` }"
              />
              <span class="relative flex items-center justify-between gap-2">
                <span class="flex min-w-0 items-center gap-1.5 text-slate-100">
                  <Icon v-if="myVote(p) === i" name="check" :size="14" class="shrink-0 text-brand-400" />
                  <span class="truncate">{{ o }}</span>
                </span>
                <span class="shrink-0 text-xs text-slate-300">
                  {{ totals(p).total ? Math.round((totals(p).counts[i] / totals(p).total) * 100) : 0 }}% · {{ totals(p).counts[i] }}
                </span>
              </span>
            </div>
          </template>
        </div>
        <div class="mt-2 flex items-center justify-between text-xs text-slate-500">
          <span>{{ totals(p).total }} vote{{ totals(p).total === 1 ? '' : 's' }}</span>
          <span v-if="isHost" class="flex gap-3">
            <button v-if="!p.closed" type="button" class="hover:text-slate-200" @click="collab.closePoll(p.id)">End poll</button>
            <button type="button" class="hover:text-red-300" @click="collab.deletePoll(p.id)">Delete</button>
          </span>
        </div>
      </div>
    </div>

    <!-- Q&A -->
    <template v-else>
      <div class="scrollbar-thin mt-3 flex-1 space-y-2 overflow-y-auto px-4 pb-2">
        <p v-if="!collab.questionList.value.length" class="pt-6 text-center text-sm text-slate-500">No questions yet. Ask the first one!</p>
        <div
          v-for="q in collab.questionList.value"
          :key="q.id"
          class="flex gap-3 rounded-xl p-3 ring-1"
          :class="q.answered ? 'bg-transparent ring-white/5 opacity-60' : 'bg-white/5 ring-white/10'"
        >
          <button
            type="button"
            class="flex h-fit shrink-0 flex-col items-center rounded-lg px-2 py-1 text-xs transition"
            :class="upvoted(q) ? 'bg-brand-400/20 text-brand-400' : 'text-slate-400 hover:bg-white/10'"
            :title="upvoted(q) ? 'Remove upvote' : 'Upvote'"
            @click="collab.toggleUpvote(q.id)"
          >
            <Icon name="thumbs-up" :size="15" />{{ upvoteCount(q) }}
          </button>
          <div class="min-w-0 flex-1">
            <p class="whitespace-pre-wrap break-words text-sm text-slate-100">{{ q.text }}</p>
            <div class="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
              <span>{{ q.identity === myIdentity ? 'You' : q.name }}</span>
              <span v-if="q.answered" class="text-brand-400">Answered</span>
              <button v-if="isHost" type="button" class="hover:text-slate-200" @click="collab.setAnswered(q.id, !q.answered)">
                {{ q.answered ? 'Mark unanswered' : 'Mark answered' }}
              </button>
              <button v-if="isHost || q.identity === myIdentity" type="button" class="hover:text-red-300" @click="collab.deleteQuestion(q.id)">Delete</button>
            </div>
          </div>
        </div>
      </div>
      <form class="m-3 flex items-end gap-2 rounded-2xl bg-white/5 p-1.5 ring-1 ring-white/10 focus-within:ring-brand-400" @submit.prevent="ask">
        <textarea
          v-model="draft"
          rows="1"
          maxlength="300"
          class="max-h-28 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-slate-500"
          placeholder="Ask a question"
          @keydown.enter.exact.prevent="ask"
        />
        <button class="flex size-9 items-center justify-center rounded-full text-brand-400 hover:bg-white/10 disabled:text-slate-600" :disabled="!draft.trim()" aria-label="Ask">
          <Icon name="send" :size="18" />
        </button>
      </form>
    </template>
  </div>
</template>

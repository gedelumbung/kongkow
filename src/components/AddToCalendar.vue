<script setup>
import { googleCalendarUrl, downloadIcs } from '../lib/calendar'
import Icon from './Icon.vue'

/** Tombol "Google Calendar" + ".ics" untuk room terjadwal. */
defineProps({ room: { type: Object, required: true }, compact: Boolean })
</script>

<template>
  <div class="flex flex-wrap items-center gap-2" :class="compact ? 'text-xs' : 'text-sm'">
    <a
      :href="googleCalendarUrl(room)"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
      title="Add to Google Calendar"
    >
      <Icon name="calendar" :size="compact ? 13 : 15" /> Google Calendar
    </a>
    <button
      type="button"
      class="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
      title="Download .ics for Apple Calendar, Outlook, etc."
      @click="downloadIcs(room)"
    >
      <Icon name="download" :size="compact ? 13 : 15" /> .ics
    </button>
  </div>
</template>

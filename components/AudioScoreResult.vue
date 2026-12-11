<script setup lang="ts">
import type { ViewerScoreData } from '~/tools/audio-score-viewer/viewerData'
import type { ArrangementSet, ScoreLyricCue, ScoreMetadata } from '~/shared/arrangement/types'
import type { SaveLyrics } from '~/composables/useLyricDraft'

const props = defineProps<{
  data: ViewerScoreData
  saveLyrics?: SaveLyrics
  draftLyrics?: ScoreLyricCue[][]
  transposeOffset?: number
}>()
const emit = defineEmits<{ draftChange: [lyrics: ScoreLyricCue[][] | null], transpose: [offset: number] }>()
const arrangements = computed<ArrangementSet>(() => ({
  mood: 'spacious-ballad', versions: [props.data.version], blockingIssues: [],
}))
const chart = computed<ScoreMetadata>(() => ({
  title: props.data.title, tempo: props.data.tempo,
}))
</script>

<template>
  <ArrangementGrid
    active :arrangements="arrangements" :chart="chart"
    :show-version-switcher="false" :reference-audio="data.referenceAudio"
    :save-lyrics="saveLyrics" :draft-lyrics="draftLyrics" :transpose-offset="transposeOffset"
    @draft-change="emit('draftChange', $event)" @transpose="emit('transpose', $event)"
  >
    <template v-if="$slots.navigation" #navigation="{ disabled }"><slot name="navigation" :disabled="disabled" /></template>
  </ArrangementGrid>
</template>

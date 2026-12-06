<script setup lang="ts">
import type { ViewerScoreData } from '~/tools/audio-score-viewer/viewerData'
import type { ArrangementSet, ScoreLyricCue, ScoreMetadata } from '~/shared/arrangement/types'

const props = defineProps<{ data: ViewerScoreData, jobId?: string, lyricsRevision?: number }>()
const revision = ref(props.lyricsRevision ?? 0)
async function saveLyrics(lyrics: ScoreLyricCue[][]) {
  const saved = await $fetch<{ revision: number }>(`/api/audio-scores/${props.jobId}/lyrics`, {
    method: 'PUT', body: { revision: revision.value, lyrics },
  })
  revision.value = saved.revision
}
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
    :save-lyrics="jobId ? saveLyrics : undefined"
  >
    <template v-if="$slots.navigation" #navigation="{ disabled }"><slot name="navigation" :disabled="disabled" /></template>
  </ArrangementGrid>
</template>

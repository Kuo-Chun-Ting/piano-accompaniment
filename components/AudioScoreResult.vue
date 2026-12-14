<script setup lang="ts">
import type { ViewerScoreData } from '~/tools/audio-score-viewer/viewerData'
import type { ArrangementSet, ScoreMetadata, ScoreVersion } from '~/shared/arrangement/types'
import type { ExportScore } from '~/shared/score-library/scoreFile'
import type { SaveScore } from '~/composables/useScoreDraft'
import type { ScoreEdits } from '~/shared/score-library/scoreDocument'

const props = defineProps<{
  data: ViewerScoreData
  saveScore?: SaveScore
  exportScore?: ExportScore
  scoreDraft?: ScoreEdits
  sourceVersion?: ScoreVersion
  correctedSignature?: ScoreEdits['keySignature']
  transposeOffset?: number
}>()
const emit = defineEmits<{ draftChange: [edits: ScoreEdits | null], transpose: [offset: number] }>()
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
    :save-score="saveScore" :export-score="exportScore" :score-draft="scoreDraft"
    :source-version="sourceVersion" :corrected-signature="correctedSignature" :transpose-offset="transposeOffset"
    @draft-change="emit('draftChange', $event)" @transpose="emit('transpose', $event)"
  >
    <template v-if="$slots.navigation" #navigation="{ disabled }"><slot name="navigation" :disabled="disabled" /></template>
  </ArrangementGrid>
</template>

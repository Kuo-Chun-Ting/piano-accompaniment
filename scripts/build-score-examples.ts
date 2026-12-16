import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PIANO_AUDIO_FILE, PIANO_AUDIO_TYPE } from '../shared/audio/referenceAudio'
import { createScoreDocument } from '../shared/score-library/scoreDocument'
import { scoreExamples, type ScoreExample } from '../shared/score-library/scoreExamples'
import { exportScoreFile } from '../shared/score-library/scoreFile'
import { parseViewerData } from '../tools/audio-score-viewer/viewerData'
import { runAudioScoreCli } from './audio-score'

async function buildExample({ slug, title }: ScoreExample): Promise<void> {
  // The CLI writes beside its input. Keep all intermediate stems out of the public site.
  const directory = await mkdtemp(join(tmpdir(), 'score-example-'))
  try {
    const input = join(directory, slug + '.wav')
    await copyFile(`public/examples/${slug}.wav`, input)
    await runAudioScoreCli([input, '--upload'])
    const output = join(directory, '.audio-score', slug)
    const source = parseViewerData(JSON.parse(await readFile(join(output, 'score.json'), 'utf8')))
    const audio = new Blob([await readFile(join(output, PIANO_AUDIO_FILE))], { type: PIANO_AUDIO_TYPE })
    const document = createScoreDocument({ id: slug, title, now: new Date() })
    const file = await exportScoreFile({ document, source: { ...source, title }, audio })
    await writeFile(`public/examples/${slug}.score.json`, new Uint8Array(await file.arrayBuffer()))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

const slug = process.argv[2]
const selected = scoreExamples.filter(item => !slug || item.slug === slug)
if (!selected.length) throw new Error('Unknown example: ' + slug)
for (const example of selected) await buildExample(example)
